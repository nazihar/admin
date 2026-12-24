import { and, asc, desc, eq, exists, ne, sql, type SQL } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { z } from "zod"

import {
  activityLog,
  employees,
  requests,
  userRoles,
  users,
} from "../db/schema"
import type {
  RequestDetails,
  RequestLists,
  RequestSummary,
} from "../shared/requests"
import type { SuggestedValue } from "../shared/suggestions"
import type { Actor } from "./actor"
import type { Database } from "./database"
import { parseInput } from "./input"
import { Refusal } from "./refusal"
import {
  canDecideProfileChange,
  currentValues,
  isSuggestSection,
} from "./requests"
import { isSameValue } from "./same-value"

const shownHistory = 50

const summaryColumns = {
  id: requests.id,
  status: requests.status,
  code: employees.code,
  fullName: employees.fullName,
  section: requests.section,
  sentAt: requests.createdAt,
  decidedAt: requests.decidedAt,
}

type SummaryRow = {
  id: string
  status: RequestSummary["status"]
  code: string
  fullName: string
  section: string | null
  sentAt: Date
  decidedAt: Date | null
}

function toSummary(row: SummaryRow): RequestSummary {
  // The query asks for profile changes only, and those always have a section.
  if (!isSuggestSection(row.section)) throw new Error("Unknown section")
  return {
    id: row.id,
    status: row.status,
    employee: { code: row.code, fullName: row.fullName },
    section: row.section,
    sentAt: row.sentAt.toISOString(),
    decidedAt: row.decidedAt?.toISOString() ?? null,
  }
}

/**
 * The same rule as canDecideProfileChange, for a whole list: HR decides for
 * everyone, and an admin only for people in HR. Nobody decides for themselves.
 */
function othersToDecide(db: Database, actor: Actor): SQL | undefined {
  const notOwn = actor.employeeId
    ? ne(requests.employeeId, actor.employeeId)
    : undefined
  if (actor.roles.includes("hr")) return notOwn ?? sql`true`
  if (!actor.roles.includes("admin")) return undefined

  const isInHr = exists(
    db
      .select({ id: users.id })
      .from(users)
      .innerJoin(userRoles, eq(userRoles.userId, users.id))
      .where(
        and(eq(users.employeeId, requests.employeeId), eq(userRoles.role, "hr"))
      )
  )
  return and(notOwn, isInHr)
}

export async function listRequests(
  db: Database,
  actor: Actor
): Promise<RequestLists> {
  const find = async (where: SQL | undefined, order: SQL, limit?: number) => {
    const query = db
      .select(summaryColumns)
      .from(requests)
      .innerJoin(employees, eq(employees.id, requests.employeeId))
      .where(and(eq(requests.kind, "profile_change"), where))
      .orderBy(order)
      .$dynamic()
    return (await (limit ? query.limit(limit) : query)).map(toSummary)
  }

  const others = othersToDecide(db, actor)
  return {
    toDecide: others
      ? await find(
          and(others, eq(requests.status, "pending")),
          asc(requests.createdAt)
        )
      : [],
    mine: actor.employeeId
      ? await find(
          eq(requests.employeeId, actor.employeeId),
          desc(requests.createdAt),
          shownHistory
        )
      : [],
    decided: others
      ? await find(
          and(others, sql`${requests.status} in ('approved', 'refused')`),
          desc(requests.decidedAt),
          shownHistory
        )
      : [],
  }
}

export async function getRequest(
  db: Database,
  actor: Actor,
  id: string
): Promise<RequestDetails> {
  const requestId = parseInput(z.uuid(), id)
  const decider = alias(employees, "decider")
  const [row] = await db
    .select({
      summary: summaryColumns,
      employeeId: requests.employeeId,
      before: requests.before,
      after: requests.after,
      reason: requests.reason,
      deciderName: decider.fullName,
      deciderEmail: users.email,
    })
    .from(requests)
    .innerJoin(employees, eq(employees.id, requests.employeeId))
    .leftJoin(users, eq(users.id, requests.decidedBy))
    .leftJoin(decider, eq(decider.id, users.employeeId))
    .where(and(eq(requests.id, requestId), eq(requests.kind, "profile_change")))
  if (!row) throw new Refusal("not_found")

  const isMine = row.employeeId === actor.employeeId
  const mayDecide = await canDecideProfileChange(db, actor, row.employeeId)
  // Say "not found" so that nobody learns about other people's requests.
  if (!isMine && !mayDecide) throw new Refusal("not_found")

  const summary = toSummary(row.summary)
  const isPending = summary.status === "pending"
  const fields = Object.keys(row.after)
  const now =
    isPending && mayDecide
      ? await currentValues(db, summary.section, row.employeeId, fields)
      : row.before

  if (!isMine) {
    await db.insert(activityLog).values({
      actorId: actor.userId,
      action: "request.viewed",
      employeeId: row.employeeId,
      details: { requestId, section: summary.section, fields },
    })
  }

  const shown = (value: unknown) =>
    value == null || Array.isArray(value)
      ? ((value ?? null) as SuggestedValue)
      : String(value)
  return {
    ...summary,
    changes: fields.map((field) => ({
      field,
      before: shown(row.before[field]),
      after: shown(row.after[field]),
      ...(isSameValue(now[field], row.before[field])
        ? {}
        : { now: shown(now[field]) }),
    })),
    reason: row.reason,
    decidedBy: row.deciderName ?? row.deciderEmail,
    isMine,
    canDecide: isPending && mayDecide,
  }
}
