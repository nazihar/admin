import { and, asc, desc, eq, inArray, ne, or, sql, type SQL } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { z } from "zod"

import { activityLog, employees, requests, users } from "../db/schema"
import type {
  ProfileChangeSummary,
  RequestDetails,
  RequestLists,
  RequestStatus,
  RequestSummary,
} from "../shared/requests"
import type { SuggestedValue } from "../shared/suggestions"
import type { Actor } from "./actor"
import { hasOtherHr, isHrAway, standsInForHr } from "./approvers"
import { currentJobs } from "./current"
import type { Database } from "./database"
import { emailHrInstead, emailStandIns } from "./emails"
import { isHrPerson } from "./has-role"
import { parseInput } from "./input"
import { findCorrections, getCorrectionDetails } from "./corrections"
import { findLeaveRequests, getLeaveDetails } from "./leave-requests"
import {
  findOwnOfficeRequests,
  findTeamOfficeRequests,
} from "./office-requests"
import { Refusal } from "./refusal"
import {
  canDecideAsHr,
  currentValues,
  isSuggestSection,
  kindOfRequest,
} from "./requests"
import { isSameValue } from "./same-value"
import { answersAs } from "./team-requests"
import { nameOfUser, nameOrNull, userName } from "./user-name"

const shownHistory = 50

const summaryColumns = {
  id: requests.id,
  status: requests.status,
  code: employees.code,
  fullName: employees.fullName,
  section: requests.section,
  fields: sql<
    string[]
  >`array(select jsonb_object_keys(${requests.after}) order by 1)`,
  sentAt: requests.createdAt,
  decidedAt: requests.decidedAt,
}

type SummaryRow = {
  id: string
  status: RequestStatus
  code: string
  fullName: string
  section: string | null
  fields: string[]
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
    fields: row.fields,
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

  return and(notOwn, isHrPerson(db, requests.employeeId))
}

const newestFirst = (
  of: (request: RequestSummary) => string | null,
  ...lists: RequestSummary[][]
) =>
  lists
    .flat()
    .sort((one, other) => (of(other) ?? "").localeCompare(of(one) ?? ""))

const oldestFirst = (one: RequestSummary, other: RequestSummary) =>
  one.sentAt.localeCompare(other.sentAt)

export async function listRequests(
  db: Database,
  actor: Actor,
  today: string,
  /** Everything that was ever asked, and not only the latest. */
  isAll = false
): Promise<RequestLists> {
  // One more than is shown tells whether there are older ones.
  const limit = isAll ? undefined : shownHistory + 1
  const latest = (requests: RequestSummary[]) =>
    isAll ? requests : requests.slice(0, shownHistory)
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
  const findTeamHistory = async (where: SQL | undefined) =>
    [
      ...(await findLeaveRequests(db, today, where, limit)),
      ...(await findCorrections(db, today, where, limit)),
    ].map(({ summary }) => summary)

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
  const forMe: RequestSummary[] = []
  const forOthers: RequestSummary[] = []
  const standsIn = await standsInForHr(db, actor, today)
  if (reachable || standsIn) {
    const waiting = and(standsIn ? undefined : reachable, isPending)
    const rows = await db
      .select({ id: requests.id })
      .from(requests)
      .where(and(others ?? sql`false`, isPending))
    const decidesAsHr = new Set(rows.map(({ id }) => id))
    const isInTeam = new Set(team)
    for (const request of [
      ...(await findLeaveRequests(db, today, waiting)),
      ...(await findCorrections(db, today, waiting)),
    ]) {
      const { summary } = request
      const asHr = standsIn || decidesAsHr.has(summary.id)
      const answer = await answersAs(db, actor, request, asHr, today)
      if (answer) forMe.push(summary)
      // Someone who stands in for HR doesn't follow the rest of HR's requests.
      else if (
        decidesAsHr.has(summary.id) ||
        isInTeam.has(request.employeeId)
      ) {
        forOthers.push(summary)
      }
    }
  }

  const office = await findTeamOfficeRequests({ db, actor, today }, limit)
  const mine = actor.employeeId
    ? eq(requests.employeeId, actor.employeeId)
    : undefined
  const allSent = mine
    ? newestFirst(
        ({ sentAt }) => sentAt,
        await findChanges(mine, desc(requests.createdAt), limit),
        await findTeamHistory(mine),
        await findOwnOfficeRequests({ db, actor, today }, limit)
      )
    : []
  const sent = latest(allSent)
  // The form for a change opens the one that waits, however old it is.
  const olderChanges = mine
    ? (
        await findChanges(and(mine, isPending), desc(requests.createdAt))
      ).filter(({ id }) => !sent.some((request) => request.id === id))
    : []
  const allDecided = newestFirst(
    ({ decidedAt }) => decidedAt,
    others
      ? await findChanges(
          and(others, isDecided),
          desc(requests.decidedAt),
          limit
        )
      : [],
    reachable ? await findTeamHistory(and(reachable, isDecided)) : [],
    office.decided
  )
  return {
    decides: reachable !== undefined || standsIn,
    toDecide: [...waitingChanges, ...forMe, ...office.toDecide].sort(
      oldestFirst
    ),
    waitingForOthers: forOthers.sort(oldestFirst),
    mine: [...sent, ...olderChanges],
    decided: latest(allDecided),
    hasOlder: {
      mine: sent.length < allSent.length,
      decided: latest(allDecided).length < allDecided.length,
    },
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
    nobodyCanAnswer:
      isPending && !(await hasOtherHr(db, row.employeeId, null, today)),
  }
}

/**
 * Tells HR about requests the manager didn't answer in time, and admins about
 * those that wait while HR is away. Once for each.
 */
export async function emailLateRequests(
  db: Database,
  today: string
): Promise<void> {
  const isPending = eq(requests.status, "pending")
  const isAway = await isHrAway(db, today)
  for (const { summary, managerId, managerApprovedBy } of [
    ...(await findLeaveRequests(db, today, isPending)),
    ...(await findCorrections(db, today, isPending)),
  ]) {
    if (summary.waitingFor === "hr" && isAway) {
      await emailStandIns(db, today, summary.id)
    } else if (summary.waitingFor === "hr" && !managerApprovedBy) {
      await emailHrInstead(db, today, summary.id, managerId)
    }
  }
}
