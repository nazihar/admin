import { and, eq } from "drizzle-orm"
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core"

import {
  activityLog,
  personalContacts,
  personalDetails,
  requests,
  userRoles,
  users,
} from "../db/schema"
import { canSuggest, type Viewer } from "../shared/access"
import { suggestedChanges, type SuggestSection } from "../shared/profile"

export type Database = PgDatabase<PgQueryResultHKT>
type Values = Record<string, unknown>

/** The signed-in person. userId is their row in our users table. */
export type Actor = Viewer & { userId: string }

/** A refusal the person can be told about. Anything else is a server error. */
export class RequestError extends Error {
  readonly code:
    | "not_found"
    | "not_allowed"
    | "invalid"
    | "nothing_changed"
    | "already_pending"
    | "already_decided"
    | "reason_needed"
    | "record_changed"

  constructor(code: RequestError["code"]) {
    super(code)
    this.name = "RequestError"
    this.code = code
  }
}

const tables = {
  personalContact: personalContacts,
  personal: personalDetails,
} satisfies Record<SuggestSection, unknown>

function isSuggestSection(section: string | null): section is SuggestSection {
  return section !== null && Object.hasOwn(tables, section)
}

/** Locks the row so that two decisions can't overwrite each other. */
async function currentValues(
  db: Database,
  section: SuggestSection,
  employeeId: string,
  fields: string[]
): Promise<Values> {
  const table = tables[section]
  const [row] = await db
    .select()
    .from(table)
    .where(eq(table.employeeId, employeeId))
    .for("update")
  return Object.fromEntries(
    fields.map((field) => [field, (row as Values | undefined)?.[field] ?? null])
  )
}

export async function suggestChange(
  db: Database,
  actor: Actor,
  section: string,
  input: unknown
): Promise<string> {
  const { employeeId } = actor
  if (
    employeeId === null ||
    !isSuggestSection(section) ||
    !canSuggest("self", section)
  ) {
    throw new RequestError("not_allowed")
  }

  const parsed = suggestedChanges[section].safeParse(input)
  if (!parsed.success) throw new RequestError("invalid")

  return db.transaction(async (tx) => {
    const values: Values = parsed.data
    const existing = await currentValues(
      tx,
      section,
      employeeId,
      Object.keys(values)
    )
    const changed = Object.keys(values).filter(
      (field) =>
        values[field] !== undefined && values[field] !== existing[field]
    )
    if (changed.length === 0) throw new RequestError("nothing_changed")

    const pick = (from: Values) =>
      Object.fromEntries(changed.map((field) => [field, from[field]]))

    const [request] = await tx
      .insert(requests)
      .values({
        kind: "profile_change",
        employeeId,
        section,
        before: pick(existing),
        after: pick(values),
      })
      .onConflictDoNothing()
      .returning({ id: requests.id })
    if (!request) throw new RequestError("already_pending")

    await tx.insert(activityLog).values({
      actorId: actor.userId,
      action: "request.sent",
      employeeId,
      details: { requestId: request.id, section, fields: changed },
    })
    return request.id
  })
}

export async function withdrawRequest(
  db: Database,
  actor: Actor,
  requestId: string
): Promise<void> {
  await db.transaction(async (tx) => {
    const request = await lockRequest(tx, requestId)
    // Say "not found" so that nobody learns about other people's requests.
    if (request.employeeId !== actor.employeeId) {
      throw new RequestError("not_found")
    }
    if (request.status !== "pending") throw new RequestError("already_decided")

    await tx
      .update(requests)
      .set({ status: "withdrawn" })
      .where(eq(requests.id, requestId))
    await tx.insert(activityLog).values({
      actorId: actor.userId,
      action: "request.withdrawn",
      employeeId: request.employeeId,
      details: { requestId },
    })
  })
}

/**
 * HR decides profile changes, but never their own. An admin may step in only
 * when the person asking is in HR.
 */
export async function canDecideProfileChange(
  db: Database,
  actor: Actor,
  employeeId: string
): Promise<boolean> {
  if (actor.employeeId === employeeId) return false
  if (actor.roles.includes("hr")) return true
  if (!actor.roles.includes("admin")) return false

  const [hr] = await db
    .select({ id: users.id })
    .from(users)
    .innerJoin(userRoles, eq(userRoles.userId, users.id))
    .where(and(eq(users.employeeId, employeeId), eq(userRoles.role, "hr")))
  return hr !== undefined
}

export type Decision =
  | {
      approve: true
      /** Set after the person has been shown that the record changed meanwhile. */
      evenIfRecordChanged?: boolean
    }
  | { approve: false; reason: string }

export async function decideProfileChange(
  db: Database,
  actor: Actor,
  requestId: string,
  decision: Decision
): Promise<void> {
  await db.transaction(async (tx) => {
    const request = await lockRequest(tx, requestId)
    const { section, employeeId } = request
    if (!isSuggestSection(section)) throw new RequestError("not_found")
    if (!(await canDecideProfileChange(tx, actor, employeeId))) {
      throw new RequestError("not_allowed")
    }
    if (request.status !== "pending") throw new RequestError("already_decided")

    const reason = decision.approve ? null : decision.reason.trim()
    if (reason === "") throw new RequestError("reason_needed")

    if (decision.approve) {
      const fields = Object.keys(request.after)
      const existing = await currentValues(tx, section, employeeId, fields)
      const changedMeanwhile = fields.some(
        (field) => existing[field] !== request.before[field]
      )
      if (changedMeanwhile && !decision.evenIfRecordChanged) {
        throw new RequestError("record_changed")
      }
      await saveValues(tx, section, employeeId, request.after)
    }

    await tx
      .update(requests)
      .set({
        status: decision.approve ? "approved" : "refused",
        decidedBy: actor.userId,
        decidedAt: new Date(),
        reason,
      })
      .where(eq(requests.id, requestId))
    await tx.insert(activityLog).values({
      actorId: actor.userId,
      action: decision.approve ? "request.approved" : "request.refused",
      employeeId,
      details: { requestId, section, fields: Object.keys(request.after) },
    })
  })
}

async function lockRequest(db: Database, requestId: string) {
  const [request] = await db
    .select()
    .from(requests)
    .where(eq(requests.id, requestId))
    .for("update")
  if (!request) throw new RequestError("not_found")
  return request
}

async function saveValues(
  db: Database,
  section: SuggestSection,
  employeeId: string,
  values: Values
) {
  const changes = { ...values, updatedAt: new Date() }

  if (section === "personalContact") {
    // This row is created with the employee, because a mobile is required.
    const saved = await db
      .update(personalContacts)
      .set(changes)
      .where(eq(personalContacts.employeeId, employeeId))
      .returning({ id: personalContacts.employeeId })
    if (saved.length === 0) throw new Error("Personal contact row is missing")
    return
  }

  await db
    .insert(personalDetails)
    .values({ employeeId, ...changes })
    .onConflictDoUpdate({ target: personalDetails.employeeId, set: changes })
}
