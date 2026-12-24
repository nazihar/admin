import {
  and,
  desc,
  eq,
  gte,
  inArray,
  lte,
  ne,
  sql,
  type SQL,
} from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { z } from "zod"

import {
  activityLog,
  employees,
  leaveEntries,
  leaveRequests,
  leaveTypes,
  requests,
  users,
} from "../db/schema"
import {
  addDays,
  addYears,
  answerDueOn,
  halfDays,
  leaveDaysByYear,
  sumDays,
  yearOf,
} from "../shared/leave-days"
import type { LeaveSettings, LeaveType } from "../shared/leave-settings"
import type { LeaveSummary } from "../shared/requests"
import { officeToday } from "../shared/today"
import type { Actor } from "./actor"
import { currentJobs, currentStatuses } from "./current"
import type { Database } from "./database"
import { log } from "./editing"
import { parseInput } from "./input"
import { balanceOf, bringUpToDate } from "./leave-entries"
import { getLeaveSettings } from "./leave-settings"
import { Refusal } from "./refusal"
import { canDecideAsHr, type Decision } from "./requests"

/** Leave can be asked for afterwards, such as after an illness. */
const daysBack = 30

const newLeave = z
  .strictObject({
    typeId: z.uuid(),
    startsOn: z.iso.date(),
    endsOn: z.iso.date(),
    halfDay: z.enum(halfDays).nullable(),
    note: z
      .string()
      .trim()
      .max(500)
      .nullable()
      .transform((text) => text || null),
  })
  .refine(({ startsOn, endsOn }) => startsOn <= endsOn, { path: ["endsOn"] })
  .refine(({ startsOn, endsOn, halfDay }) => !halfDay || startsOn === endsOn, {
    path: ["halfDay"],
  })

async function lockEmployee(db: Database, employeeId: string) {
  const [person] = await db
    .select()
    .from(employees)
    .where(eq(employees.id, employeeId))
    .for("update")
  return person
}

/** Requests of one person that take up days, or still may. */
export function findOpenLeave(db: Database, employeeId: string) {
  return db
    .select({
      id: requests.id,
      status: requests.status,
      typeId: leaveRequests.typeId,
      startsOn: leaveRequests.startsOn,
      endsOn: leaveRequests.endsOn,
      halfDay: leaveRequests.halfDay,
      daysByYear: leaveRequests.daysByYear,
    })
    .from(requests)
    .innerJoin(leaveRequests, eq(leaveRequests.requestId, requests.id))
    .where(
      and(
        eq(requests.employeeId, employeeId),
        inArray(requests.status, ["pending", "approved"])
      )
    )
}
type OpenLeave = Awaited<ReturnType<typeof findOpenLeave>>[number]

/** Days in requests that wait, for a type and the year of its balance. */
export function waitingDays(
  open: Pick<OpenLeave, "status" | "typeId" | "daysByYear">[],
  type: Pick<LeaveType, "id" | "grant">,
  year: number
): number {
  return open
    .filter(({ status, typeId }) => status === "pending" && typeId === type.id)
    .reduce(
      (sum, { daysByYear }) =>
        sum +
        (type.grant === "earned"
          ? sumDays(daysByYear)
          : (daysByYear[year] ?? 0)),
      0
    )
}

/** Refuses if the balance can't cover the days, besides those that wait. */
async function requireBalance(
  db: Database,
  person: typeof employees.$inferSelect,
  type: LeaveType,
  settings: LeaveSettings,
  daysByYear: Record<string, number>,
  waiting: OpenLeave[],
  today: string
) {
  if (type.grant === "none") return
  const years = Object.keys(daysByYear).map(Number)
  const lastYear = Math.max(yearOf(today), ...years)
  const entries = await bringUpToDate(db, person, settings, today, lastYear)
  const isShort = (year: number, days: number) =>
    balanceOf(entries, type, year) - waitingDays(waiting, type, year) < days

  if (
    type.grant === "earned"
      ? isShort(lastYear, sumDays(daysByYear))
      : years.some((year) => isShort(year, daysByYear[year]))
  ) {
    throw new Refusal("not_enough_days")
  }
}

const overlaps = (
  one: Pick<OpenLeave, "startsOn" | "endsOn" | "halfDay">,
  other: Pick<OpenLeave, "startsOn" | "endsOn" | "halfDay">
) =>
  one.startsOn <= other.endsOn &&
  other.startsOn <= one.endsOn &&
  // A morning and an afternoon of the same day don't clash.
  !(one.halfDay && other.halfDay && one.halfDay !== other.halfDay)

export async function requestLeave(
  db: Database,
  actor: Actor,
  today: string,
  input: unknown
): Promise<string> {
  const { employeeId } = actor
  if (employeeId === null) throw new Refusal("not_allowed")
  const { typeId, note, ...dates } = parseInput(newLeave, input)
  if (dates.startsOn < addDays(today, -daysBack)) {
    throw new Refusal("invalid", ["startsOn"])
  }
  if (dates.endsOn > addYears(today, 1)) {
    throw new Refusal("invalid", ["endsOn"])
  }

  return db.transaction(async (tx) => {
    const person = await lockEmployee(tx, employeeId)
    if (dates.startsOn < person.joiningDate) {
      throw new Refusal("invalid", ["startsOn"])
    }
    const settings = await getLeaveSettings(tx)
    const type = settings.types.find(({ id }) => id === typeId)
    if (!type?.active) throw new Refusal("invalid", ["typeId"])

    const daysByYear = leaveDaysByYear(dates, type.countsDaysOff, {
      weekend: settings.weekend,
      holidays: new Set(settings.holidays.map(({ date }) => date)),
    })
    if (sumDays(daysByYear) === 0) throw new Refusal("no_working_days")

    const open = await findOpenLeave(tx, employeeId)
    if (open.some((leave) => overlaps(leave, dates))) {
      throw new Refusal("already_away")
    }
    await requireBalance(tx, person, type, settings, daysByYear, open, today)

    const [{ id: requestId }] = await tx
      .insert(requests)
      .values({ kind: "leave", employeeId, before: {}, after: {} })
      .returning({ id: requests.id })
    await tx
      .insert(leaveRequests)
      .values({ requestId, typeId, note, daysByYear, ...dates })
    await log(tx, actor, employeeId, "request.sent", {
      requestId,
      part: "leave",
    })
    return requestId
  })
}

async function lockLeave(db: Database, requestId: string) {
  const [request] = await db
    .select()
    .from(requests)
    .where(and(eq(requests.id, requestId), eq(requests.kind, "leave")))
    .for("update")
  const [leave] = await db
    .select()
    .from(leaveRequests)
    .where(eq(leaveRequests.requestId, requestId))
  if (!request || !leave) throw new Refusal("not_found")
  return { request, leave }
}

/** The person's own manager decides, and HR steps in when needed. */
export async function canDecideLeave(
  db: Database,
  actor: Actor,
  employeeId: string,
  today: string
): Promise<boolean> {
  if (actor.employeeId === employeeId) return false
  if (actor.employeeId) {
    const jobs = currentJobs(db, today)
    const [job] = await db
      .select({ managerId: jobs.managerId })
      .from(jobs)
      .where(eq(jobs.employeeId, employeeId))
    if (job?.managerId === actor.employeeId) return true
  }
  return canDecideAsHr(db, actor, employeeId)
}

export async function decideLeave(
  db: Database,
  actor: Actor,
  requestId: string,
  decision: Decision,
  today: string
): Promise<void> {
  await db.transaction(async (tx) => {
    const { request, leave } = await lockLeave(tx, requestId)
    const { employeeId } = request
    if (!(await canDecideLeave(tx, actor, employeeId, today))) {
      throw new Refusal("not_allowed")
    }
    if (request.status !== "pending") throw new Refusal("already_decided")
    const reason = decision.approve ? null : decision.reason.trim()
    if (reason === "") throw new Refusal("reason_needed")

    if (decision.approve) {
      const person = await lockEmployee(tx, employeeId)
      const settings = await getLeaveSettings(tx)
      const type = settings.types.find(({ id }) => id === leave.typeId)!
      // HR may have corrected the balance after the request was sent.
      await requireBalance(
        tx,
        person,
        type,
        settings,
        leave.daysByYear,
        [],
        today
      )
      await addEntries(tx, actor, request, leave, "used")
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
    await log(
      tx,
      actor,
      employeeId,
      decision.approve ? "request.approved" : "request.refused",
      { requestId, part: "leave" }
    )
  })
}

/** Takes the days off the balance, or gives them back. */
async function addEntries(
  db: Database,
  actor: Actor,
  { id: requestId, employeeId }: { id: string; employeeId: string },
  { typeId, daysByYear }: typeof leaveRequests.$inferSelect,
  kind: "used" | "returned"
) {
  await db.insert(leaveEntries).values(
    Object.entries(daysByYear).map(([year, days]) => ({
      employeeId,
      typeId,
      kind,
      requestId,
      year: Number(year),
      days: kind === "used" ? -days : days,
      createdBy: actor.userId,
    }))
  )
}

/**
 * People can call off their own leave until it starts. After that only HR
 * can, and never for themselves.
 */
async function canCancel(
  db: Database,
  actor: Actor,
  request: { employeeId: string; status: string },
  startsOn: string,
  today: string
): Promise<boolean> {
  if (request.status !== "approved") return false
  if (request.employeeId === actor.employeeId) return startsOn > today
  return canDecideAsHr(db, actor, request.employeeId)
}

export async function cancelLeave(
  db: Database,
  actor: Actor,
  requestId: string,
  today: string
): Promise<void> {
  await db.transaction(async (tx) => {
    const { request, leave } = await lockLeave(tx, requestId)
    const isMine = request.employeeId === actor.employeeId
    const mayDecide = await canDecideLeave(tx, actor, request.employeeId, today)
    if (!isMine && !mayDecide) throw new Refusal("not_found")
    if (request.status !== "approved") throw new Refusal("already_decided")
    if (!(await canCancel(tx, actor, request, leave.startsOn, today))) {
      throw new Refusal("not_allowed")
    }

    await lockEmployee(tx, request.employeeId)
    await addEntries(tx, actor, request, leave, "returned")
    await tx
      .update(requests)
      .set({ status: "cancelled" })
      .where(eq(requests.id, requestId))
    await log(tx, actor, request.employeeId, "leave.cancelled", { requestId })
  })
}

/** Leave requests, with what is needed to choose who answers them. */
export async function findLeaveRequests(
  db: Database,
  today: string,
  where: SQL | undefined,
  limit?: number
) {
  const jobs = currentJobs(db, today)
  const statuses = currentStatuses(db, today)
  const managerUsers = alias(users, "manager_users")
  const isManagerAway = sql<boolean>`exists (
    select 1 from requests as away
    join leave_requests as away_dates on away_dates.request_id = away.id
    where away.employee_id = ${jobs.managerId}
      and away.status = 'approved'
      and ${today}::date between away_dates.starts_on and away_dates.ends_on
  )`

  const query = db
    .select({
      id: requests.id,
      status: requests.status,
      employeeId: requests.employeeId,
      code: employees.code,
      fullName: employees.fullName,
      sentAt: requests.createdAt,
      decidedAt: requests.decidedAt,
      typeName: leaveTypes.name,
      startsOn: leaveRequests.startsOn,
      endsOn: leaveRequests.endsOn,
      halfDay: leaveRequests.halfDay,
      daysByYear: leaveRequests.daysByYear,
      managerId: jobs.managerId,
      canManagerAnswer: sql<boolean>`coalesce(
        ${managerUsers.id} is not null
        and ${managerUsers.disabledAt} is null
        and ${statuses.status} <> 'left'
        and not ${isManagerAway}, false)`,
    })
    .from(requests)
    .innerJoin(leaveRequests, eq(leaveRequests.requestId, requests.id))
    .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.typeId))
    .innerJoin(employees, eq(employees.id, requests.employeeId))
    .leftJoin(jobs, eq(jobs.employeeId, requests.employeeId))
    .leftJoin(managerUsers, eq(managerUsers.employeeId, jobs.managerId))
    .leftJoin(statuses, eq(statuses.employeeId, jobs.managerId))
    .where(where)
    .orderBy(desc(requests.createdAt))
    .$dynamic()
  const rows = await (limit ? query.limit(limit) : query)

  return rows.map(
    ({ code, fullName, sentAt, decidedAt, daysByYear, ...row }) => {
      const { id, status, typeName, startsOn, endsOn, halfDay } = row
      const summary: LeaveSummary = {
        id,
        kind: "leave",
        status,
        employee: { code, fullName },
        sentAt: sentAt.toISOString(),
        decidedAt: decidedAt?.toISOString() ?? null,
        typeName,
        startsOn,
        endsOn,
        halfDay,
        days: sumDays(daysByYear),
        dueOn: answerDueOn(officeToday(sentAt), startsOn),
      }
      return {
        summary,
        managerId: row.managerId,
        /** HR answers when the manager can't, or didn't in time. */
        needsHr: !row.canManagerAnswer || summary.dueOn <= today,
      }
    }
  )
}

/** Those with the same manager who have approved leave on the same days. */
async function findTeammatesAway(
  db: Database,
  employeeId: string,
  { startsOn, endsOn }: { startsOn: string; endsOn: string },
  today: string
) {
  const jobs = currentJobs(db, today)
  const [own] = await db
    .select({ managerId: jobs.managerId })
    .from(jobs)
    .where(eq(jobs.employeeId, employeeId))
  if (!own?.managerId) return []

  return db
    .selectDistinct({ code: employees.code, fullName: employees.fullName })
    .from(requests)
    .innerJoin(leaveRequests, eq(leaveRequests.requestId, requests.id))
    .innerJoin(employees, eq(employees.id, requests.employeeId))
    .innerJoin(jobs, eq(jobs.employeeId, employees.id))
    .where(
      and(
        eq(requests.status, "approved"),
        eq(jobs.managerId, own.managerId),
        ne(employees.id, employeeId),
        lte(leaveRequests.startsOn, endsOn),
        gte(leaveRequests.endsOn, startsOn)
      )
    )
    .orderBy(employees.fullName)
}

export async function getLeaveDetails(
  db: Database,
  actor: Actor,
  requestId: string,
  today: string
) {
  return db.transaction(async (tx) => {
    const { request, leave } = await lockLeave(tx, requestId)
    const isMine = request.employeeId === actor.employeeId
    const mayDecide = await canDecideLeave(tx, actor, request.employeeId, today)
    // Say "not found" so that nobody learns about other people's requests.
    if (!isMine && !mayDecide) throw new Refusal("not_found")

    const [{ summary }] = await findLeaveRequests(
      tx,
      today,
      eq(requests.id, requestId)
    )
    const person = await lockEmployee(tx, request.employeeId)
    const settings = await getLeaveSettings(tx)
    const type = settings.types.find(({ id }) => id === leave.typeId)!
    const year = yearOf(leave.startsOn)
    const entries = await bringUpToDate(
      tx,
      person,
      settings,
      today,
      Math.max(yearOf(today), year)
    )
    if (!isMine) {
      await tx.insert(activityLog).values({
        actorId: actor.userId,
        action: "request.viewed",
        employeeId: request.employeeId,
        details: { requestId, part: "leave" },
      })
    }

    const team = mayDecide
      ? await findTeammatesAway(tx, request.employeeId, leave, today)
      : undefined

    return {
      ...summary,
      ...(team && { alsoAway: team }),
      note: leave.note,
      left: type.grant === "none" ? null : balanceOf(entries, type, year),
      reason: request.reason,
      decidedByUser: request.decidedBy,
      isMine,
      canDecide: request.status === "pending" && mayDecide,
      canCancel: await canCancel(tx, actor, request, leave.startsOn, today),
    }
  })
}
