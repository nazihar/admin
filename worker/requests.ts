import { and, eq } from "drizzle-orm"
import { z } from "zod"

import {
  activityLog,
  employees,
  personalContacts,
  personalDetails,
  requests,
  userRoles,
  users,
} from "../db/schema"
import { canSuggest } from "../shared/access"
import type { Background } from "../shared/background"
import { suggestedChanges, type SuggestSection } from "../shared/suggestions"
import type { Actor } from "./actor"
import { getBackground, replaceBackground } from "./background"
import type { Database } from "./database"
import { tellAnswer, tellNewRequest } from "./emails"
import { parseInput } from "./input"
import { settle } from "./news"
import { Refusal } from "./refusal"
import { isSameValue } from "./same-value"

type Values = Record<string, unknown>

const tables = {
  personalContact: personalContacts,
  personal: personalDetails,
} satisfies Record<Exclude<SuggestSection, "background">, unknown>

export function isSuggestSection(
  section: string | null
): section is SuggestSection {
  return section !== null && Object.hasOwn(suggestedChanges, section)
}

/** Locks the values so that two decisions can't overwrite each other. */
export async function currentValues(
  db: Database,
  section: SuggestSection,
  employeeId: string,
  fields: string[]
): Promise<Values> {
  const row = await findValues(db, section, employeeId)
  return Object.fromEntries(
    fields.map((field) => [field, row?.[field] ?? null])
  )
}

async function findValues(
  db: Database,
  section: SuggestSection,
  employeeId: string
): Promise<Values | undefined> {
  if (section === "background") {
    // The lists have no row of their own, so editing them locks the employee.
    await db
      .select({ id: employees.id })
      .from(employees)
      .where(eq(employees.id, employeeId))
      .for("update")
    return getBackground(db, employeeId)
  }
  const table = tables[section]
  const [row] = await db
    .select()
    .from(table)
    .where(eq(table.employeeId, employeeId))
    .for("update")
  return row
}

export async function suggestChange(
  db: Database,
  actor: Actor,
  section: string,
  input: unknown,
  today: string,
  /** Their own request that waits, when these are its corrected values. */
  replaces?: string
): Promise<string> {
  const { employeeId } = actor
  if (
    employeeId === null ||
    !isSuggestSection(section) ||
    !canSuggest("self", section)
  ) {
    throw new Refusal("not_allowed")
  }

  const values = parseInput<Values>(suggestedChanges[section], input)

  return db.transaction(async (tx) => {
    // HR may be looking at the old values, so those can't be approved anymore.
    if (replaces) await withdraw(tx, actor, replaces, section)
    const existing = await currentValues(
      tx,
      section,
      employeeId,
      Object.keys(values)
    )
    const changed = Object.keys(values).filter(
      (field) =>
        values[field] !== undefined &&
        !isSameValue(values[field], existing[field])
    )
    if (changed.length === 0) throw new Refusal("nothing_changed")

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
    if (!request) throw new Refusal("already_pending")

    await tx.insert(activityLog).values({
      actorId: actor.userId,
      action: "request.sent",
      employeeId,
      details: { requestId: request.id, section, fields: changed },
    })
    await tellNewRequest(tx, today, request.id)
    return request.id
  })
}

export async function withdrawRequest(
  db: Database,
  actor: Actor,
  requestId: string
): Promise<void> {
  await db.transaction((tx) => withdraw(tx, actor, requestId))
}

async function withdraw(
  db: Database,
  actor: Actor,
  requestId: string,
  /** Only a request about this part of the record. */
  section?: SuggestSection
): Promise<void> {
  const request = await lockRequest(db, requestId)
  // Say "not found" so that nobody learns about other people's requests.
  if (
    request.employeeId !== actor.employeeId ||
    (section && request.section !== section)
  ) {
    throw new Refusal("not_found")
  }
  if (request.status !== "pending") throw new Refusal("already_decided")

  await db
    .update(requests)
    .set({ status: "withdrawn" })
    .where(eq(requests.id, requestId))
  await settle(db, [`/approvals/${requestId}`])
  await db.insert(activityLog).values({
    actorId: actor.userId,
    action: "request.withdrawn",
    employeeId: request.employeeId,
    details: { requestId },
  })
}

/**
 * HR may decide everyone's requests except their own. An admin may step in
 * only when the person asking is in HR. See also standsInForHr.
 */
export async function canDecideAsHr(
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

const decisionInput = z.discriminatedUnion("approve", [
  z.strictObject({
    approve: z.literal(true),
    evenIfRecordChanged: z.boolean().optional(),
  }),
  z.strictObject({ approve: z.literal(false), reason: z.string().max(1000) }),
])

export const parseDecision = (input: unknown): Decision =>
  parseInput(decisionInput, input)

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
  decision: Decision,
  today: string
): Promise<void> {
  await db.transaction(async (tx) => {
    const request = await lockRequest(tx, requestId)
    const { section, employeeId } = request
    if (!isSuggestSection(section)) throw new Refusal("not_found")
    if (!(await canDecideAsHr(tx, actor, employeeId))) {
      throw new Refusal("not_allowed")
    }
    if (request.status !== "pending") throw new Refusal("already_decided")

    const reason = decision.approve ? null : decision.reason.trim()
    if (reason === "") throw new Refusal("reason_needed")

    if (decision.approve) {
      const fields = Object.keys(request.after)
      const existing = await currentValues(tx, section, employeeId, fields)
      const changedMeanwhile = fields.some(
        (field) => !isSameValue(existing[field], request.before[field])
      )
      if (changedMeanwhile && !decision.evenIfRecordChanged) {
        throw new Refusal("record_changed")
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
    await tellAnswer(tx, today, actor, requestId)
  })
}

export async function kindOfRequest(db: Database, requestId: string) {
  const [request] = await db
    .select({ kind: requests.kind })
    .from(requests)
    .where(eq(requests.id, requestId))
  return request?.kind
}

async function lockRequest(db: Database, requestId: string) {
  const [request] = await db
    .select()
    .from(requests)
    .where(eq(requests.id, requestId))
    .for("update")
  if (!request) throw new Refusal("not_found")
  return request
}

async function saveValues(
  db: Database,
  section: SuggestSection,
  employeeId: string,
  values: Values
) {
  if (section === "background") {
    // Checked when it was sent, so it has the right shape.
    await replaceBackground(db, employeeId, values as Partial<Background>)
    return
  }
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
