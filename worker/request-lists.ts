import {
  and,
  asc,
  desc,
  eq,
  exists,
  inArray,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm"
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
  ProfileChangeSummary,
  RequestDetails,
  RequestLists,
  RequestSummary,
} from "../shared/requests"
import type { SuggestedValue } from "../shared/suggestions"
import type { UserName } from "../shared/users"
import type { Actor } from "./actor"
import { currentJobs } from "./current"
import type { Database } from "./database"
import { parseInput } from "./input"
import { findCorrections, getCorrectionDetails } from "./corrections"
import { findLeaveRequests, getLeaveDetails } from "./leave-requests"
import { Refusal } from "./refusal"
import {
  canDecideAsHr,
  currentValues,
  isSuggestSection,
  kindOfRequest,
} from "./requests"
import { isSameValue } from "./same-value"
import { nameOrNull, userName } from "./user-name"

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

function toSummary(row: SummaryRow): ProfileChangeSummary {
  // The query asks for profile changes only, and those always have a section.
  if (!isSuggestSection(row.section)) throw new Error("Unknown section")
  return {
    id: row.id,
    kind: "profile_change",
    status: row.status,
    employee: { code: row.code, fullName: row.fullName },
    section: row.section,
    sentAt: row.sentAt.toISOString(),
    decidedAt: row.decidedAt?.toISOString() ?? null,
  }
}

/**
 * The same rule as canDecideAsHr, for a whole list: HR decides for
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

const newestFirst = (
  of: (request: RequestSummary) => string | null,
  ...lists: RequestSummary[][]
) =>
  lists
    .flat()
    .sort((one, other) => (of(other) ?? "").localeCompare(of(one) ?? ""))
    .slice(0, shownHistory)

export async function listRequests(
  db: Database,
  actor: Actor,
  today: string
): Promise<RequestLists> {
  const findChanges = async (
    where: SQL | undefined,
    order: SQL,
    limit?: number
  ) => {
    const query = db
      .select(summaryColumns)
      .from(requests)
      .innerJoin(employees, eq(employees.id, requests.employeeId))
      .where(and(eq(requests.kind, "profile_change"), where))
      .orderBy(order)
      .$dynamic()
    return (await (limit ? query.limit(limit) : query)).map(toSummary)
  }
  /** Leave and corrections, which the person's own manager answers. */
  const findForManagers = async (where: SQL | undefined, limit?: number) => [
    ...(await findLeaveRequests(db, today, where, limit)),
    ...(await findCorrections(db, today, where, limit)),
  ]
  const findTeamHistory = async (where: SQL | undefined) =>
    (await findForManagers(where, shownHistory)).map(({ summary }) => summary)

  const isPending = eq(requests.status, "pending")
  const isDecided = sql`${requests.status} in ('approved', 'refused', 'cancelled')`
  const others = othersToDecide(db, actor)
  const team = await myTeam(db, actor, today)
  const fromTeam =
    team.length > 0 ? inArray(requests.employeeId, team) : undefined
  const reachable = or(others, fromTeam)

  const waitingChanges = others
    ? await findChanges(and(others, isPending), asc(requests.createdAt))
    : []
  const waitingForTeam = reachable
    ? await findForManagers(and(reachable, isPending))
    : []
  const isForMe = ({ managerId, needsHr }: (typeof waitingForTeam)[number]) =>
    needsHr || managerId === actor.employeeId

  const mine = actor.employeeId
    ? eq(requests.employeeId, actor.employeeId)
    : undefined
  return {
    decides: reachable !== undefined,
    toDecide: [
      ...waitingChanges,
      ...waitingForTeam.filter(isForMe).map(({ summary }) => summary),
    ].sort((one, other) => one.sentAt.localeCompare(other.sentAt)),
    waitingForManager: waitingForTeam
      .filter((request) => !isForMe(request))
      .map(({ summary }) => summary),
    mine: mine
      ? newestFirst(
          ({ sentAt }) => sentAt,
          await findChanges(mine, desc(requests.createdAt), shownHistory),
          await findTeamHistory(mine)
        )
      : [],
    decided: newestFirst(
      ({ decidedAt }) => decidedAt,
      others
        ? await findChanges(
            and(others, isDecided),
            desc(requests.decidedAt),
            shownHistory
          )
        : [],
      reachable ? await findTeamHistory(and(reachable, isDecided)) : []
    ),
  }
}

/** The people who report to this person now. */
async function myTeam(
  db: Database,
  actor: Actor,
  today: string
): Promise<string[]> {
  if (!actor.employeeId) return []
  const jobs = currentJobs(db, today)
  const rows = await db
    .select({ employeeId: jobs.employeeId })
    .from(jobs)
    .where(eq(jobs.managerId, actor.employeeId))
  return rows.map(({ employeeId }) => employeeId)
}

export async function getRequest(
  db: Database,
  actor: Actor,
  id: string,
  today: string
): Promise<RequestDetails> {
  const requestId = parseInput(z.uuid(), id)
  const kind = await kindOfRequest(db, requestId)
  if (kind === "leave" || kind === "attendance_correction") {
    const getDetails = kind === "leave" ? getLeaveDetails : getCorrectionDetails
    const { decidedByUser, ...details } = await getDetails(
      db,
      actor,
      requestId,
      today
    )
    return {
      ...details,
      decidedBy: decidedByUser ? await nameOfUser(db, decidedByUser) : null,
    }
  }

  const decider = alias(employees, "decider")
  const [row] = await db
    .select({
      summary: summaryColumns,
      employeeId: requests.employeeId,
      before: requests.before,
      after: requests.after,
      reason: requests.reason,
      decidedBy: userName(decider),
    })
    .from(requests)
    .innerJoin(employees, eq(employees.id, requests.employeeId))
    .leftJoin(users, eq(users.id, requests.decidedBy))
    .leftJoin(decider, eq(decider.id, users.employeeId))
    .where(and(eq(requests.id, requestId), eq(requests.kind, "profile_change")))
  if (!row) throw new Refusal("not_found")

  const isMine = row.employeeId === actor.employeeId
  const mayDecide = await canDecideAsHr(db, actor, row.employeeId)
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
    decidedBy: nameOrNull(row.decidedBy),
    isMine,
    canDecide: isPending && mayDecide,
  }
}

async function nameOfUser(db: Database, userId: string): Promise<UserName> {
  const [user] = await db
    .select(userName(employees))
    .from(users)
    .leftJoin(employees, eq(employees.id, users.employeeId))
    .where(eq(users.id, userId))
  return user
}
