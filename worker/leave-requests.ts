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
import { z } from "zod"

import {
  activityLog,
  employees,
  leaveEntries,
  leaveRequests,
  leaveTypes,
  requests,
} from "../db/schema"
import { daysToEnter } from "../shared/attendance"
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
import { approversOf, canDecideForTeam } from "./approvers"
import { currentJobs } from "./current"
import type { Database } from "./database"
import { log, openRecord, type Context } from "./editing"
import {
  emailCancelledLeave,
  emailEntered,
  emailNewRequest,
  emailShortenedLeave,
} from "./emails"
import { parseInput } from "./input"
import { balanceOf, bringUpToDate } from "./leave-entries"
import { getLeaveSettings } from "./leave-settings"
import { Refusal } from "./refusal"
import { canDecideAsHr, type Decision } from "./requests"
import {
  answerTeamRequest,
  decisionDetails,
  enteredBy,
  waitingState,
} from "./team-requests"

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

  return db.transaction(async (tx) => {
    const person = await lockEmployee(tx, employeeId)
    const { requestId } = await saveLeave(tx, person, today, daysBack, input)
    await log(tx, actor, employeeId, "request.sent", {
      requestId,
      part: "leave",
    })
    await emailNewRequest(tx, today, requestId)
    return requestId
  })
}

/** Leave that HR writes down for someone else. It needs no more answers. */
export async function enterLeave(
  context: Context,
  input: unknown
): Promise<string> {
  const { db, actor, today } = context
  return db.transaction(async (tx) => {
    const person = await openRecord(tx, context, ["leave"])
    const { requestId, leave } = await saveLeave(
      tx,
      person,
      today,
      daysToEnter,
      input,
      enteredBy(actor)
    )
    const request = { id: requestId, employeeId: person.id }
    await addEntries(tx, actor, request, leave, "used")
    await log(tx, actor, person.id, "request.entered", {
      requestId,
      part: "leave",
    })
    await emailEntered(tx, today, actor, requestId)
    return requestId
  })
}

/** Checks new leave of a person whose record is locked, and saves it. */
async function saveLeave(
  db: Database,
  person: typeof employees.$inferSelect,
  today: string,
  daysBack: number,
  input: unknown,
  answer?: ReturnType<typeof enteredBy>
) {
  const { typeId, note, ...dates } = parseInput(newLeave, input)
  if (
    dates.startsOn < addDays(today, -daysBack) ||
    dates.startsOn < person.joiningDate
  ) {
    throw new Refusal("invalid", ["startsOn"])
  }
  if (dates.endsOn > addYears(today, 1)) {
    throw new Refusal("invalid", ["endsOn"])
  }
  const settings = await getLeaveSettings(db)
  const type = settings.types.find(({ id }) => id === typeId)
  if (!type?.active) throw new Refusal("invalid", ["typeId"])

  const daysByYear = leaveDaysByYear(dates, type.countsDaysOff, {
    weekend: settings.weekend,
    holidays: new Set(settings.holidays.map(({ date }) => date)),
  })
  if (sumDays(daysByYear) === 0) throw new Refusal("no_working_days")

  const open = await findOpenLeave(db, person.id)
  if (open.some((leave) => overlaps(leave, dates))) {
    throw new Refusal("already_away")
  }
  await requireBalance(db, person, type, settings, daysByYear, open, today)

  const [{ id: requestId }] = await db
    .insert(requests)
    .values({
      kind: "leave",
      employeeId: person.id,
      before: {},
      after: {},
      ...answer,
    })
    .returning({ id: requests.id })
  const [leave] = await db
    .insert(leaveRequests)
    .values({ requestId, typeId, note, daysByYear, ...dates })
    .returning()
  return { requestId, leave }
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

export async function decideLeave(
  db: Database,
  actor: Actor,
  requestId: string,
  decision: Decision,
  today: string
): Promise<void> {
  await db.transaction(async (tx) => {
    const { request, leave } = await lockLeave(tx, requestId)
    const [found] = await findLeaveRequests(
      tx,
      today,
      eq(requests.id, requestId)
    )
    const isApproved = await answerTeamRequest(
      tx,
      actor,
      found,
      "leave",
      decision,
      today,
      async () => {
        const person = await lockEmployee(tx, request.employeeId)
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
      }
    )
    if (isApproved) await addEntries(tx, actor, request, leave, "used")
  })
}

/** Takes the days off the balance, or gives them back. */
async function addEntries(
  db: Database,
  actor: Actor,
  { id: requestId, employeeId }: { id: string; employeeId: string },
  {
    typeId,
    daysByYear,
  }: Pick<typeof leaveRequests.$inferSelect, "typeId" | "daysByYear">,
  kind: "used" | "returned"
) {
  // Holidays that were added later can leave a year without any.
  const years = Object.entries(daysByYear).filter(([, days]) => days > 0)
  if (years.length === 0) return
  await db.insert(leaveEntries).values(
    years.map(([year, days]) => ({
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

/** Shortening gives days back, so nobody does that for themselves. */
const canShorten = async (
  db: Database,
  actor: Actor,
  request: { employeeId: string; status: string },
  leave: { startsOn: string; endsOn: string }
) =>
  request.status === "approved" &&
  leave.startsOn < leave.endsOn &&
  (await canDecideAsHr(db, actor, request.employeeId))

/** Approved leave to change, for the people who may know about it. */
async function lockApprovedLeave(
  db: Database,
  actor: Actor,
  requestId: string,
  today: string
) {
  const { request, leave } = await lockLeave(db, requestId)
  const { employeeId } = request
  if (
    employeeId !== actor.employeeId &&
    !(await canDecideForTeam(db, actor, employeeId, today))
  ) {
    throw new Refusal("not_found")
  }
  if (request.status !== "approved") throw new Refusal("already_decided")
  await lockEmployee(db, employeeId)
  return { request, leave }
}

export async function cancelLeave(
  db: Database,
  actor: Actor,
  requestId: string,
  today: string
): Promise<void> {
  await db.transaction(async (tx) => {
    const { request, leave } = await lockApprovedLeave(
      tx,
      actor,
      requestId,
      today
    )
    if (!(await canCancel(tx, actor, request, leave.startsOn, today))) {
      throw new Refusal("not_allowed")
    }

    await addEntries(tx, actor, request, leave, "returned")
    await tx
      .update(requests)
      .set({ status: "cancelled" })
      .where(eq(requests.id, requestId))
    await log(tx, actor, request.employeeId, "leave.cancelled", { requestId })
    await emailCancelledLeave(tx, today, actor, requestId)
  })
}

const shorterLeave = z.strictObject({ endsOn: z.iso.date() })

/** For someone who came back early. The days after it go to the balance. */
export async function shortenLeave(
  db: Database,
  actor: Actor,
  requestId: string,
  today: string,
  input: unknown
): Promise<void> {
  const { endsOn } = parseInput(shorterLeave, input)
  await db.transaction(async (tx) => {
    const { request, leave } = await lockApprovedLeave(
      tx,
      actor,
      requestId,
      today
    )
    if (!(await canShorten(tx, actor, request, leave))) {
      throw new Refusal("not_allowed")
    }
    if (endsOn < leave.startsOn || endsOn >= leave.endsOn) {
      throw new Refusal("invalid", ["endsOn"])
    }

    const settings = await getLeaveSettings(tx)
    const type = settings.types.find(({ id }) => id === leave.typeId)!
    const counted = leaveDaysByYear({ ...leave, endsOn }, type.countsDaysOff, {
      weekend: settings.weekend,
      holidays: new Set(settings.holidays.map(({ date }) => date)),
    })
    // The weekend may have changed since the leave was counted, and that never
    // makes shorter leave use more days.
    const before = leave.daysByYear
    const daysByYear = Object.fromEntries(
      Object.entries(before).map(([year, days]) => [
        year,
        Math.min(days, counted[year] ?? 0),
      ])
    )
    if (sumDays(daysByYear) === 0) throw new Refusal("no_working_days")
    const returned = Object.fromEntries(
      Object.entries(before).map(([year, days]) => [
        year,
        days - daysByYear[year],
      ])
    )

    await addEntries(
      tx,
      actor,
      request,
      { typeId: leave.typeId, daysByYear: returned },
      "returned"
    )
    await tx
      .update(leaveRequests)
      .set({ endsOn, daysByYear })
      .where(eq(leaveRequests.requestId, requestId))
    await log(tx, actor, request.employeeId, "leave.shortened", { requestId })
    await emailShortenedLeave(tx, today, actor, requestId)
  })
}

/** Leave requests, with what is needed to choose who answers them. */
export async function findLeaveRequests(
  db: Database,
  today: string,
  where: SQL | undefined,
  limit?: number
) {
  const approvers = approversOf(db, today)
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
      // Only a changed holiday leaves a note. See worker/holiday-leave.ts.
      daysChangedAt: sql<string | null>`(
        select max(changed.created_at) from leave_entries as changed
        where changed.request_id = ${requests.id} and changed.note is not null
      )`,
      managerApprovedBy: requests.managerApprovedBy,
      managerId: approvers.managerId,
      canManagerAnswer: approvers.canManagerAnswer,
    })
    .from(requests)
    .innerJoin(leaveRequests, eq(leaveRequests.requestId, requests.id))
    .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.typeId))
    .innerJoin(employees, eq(employees.id, requests.employeeId))
    .leftJoin(approvers, eq(approvers.employeeId, requests.employeeId))
    .where(where)
    .orderBy(desc(requests.createdAt))
    .$dynamic()
  const rows = await (limit ? query.limit(limit) : query)

  return rows.map(
    ({
      code,
      fullName,
      sentAt,
      decidedAt,
      daysByYear,
      daysChangedAt,
      ...row
    }) => {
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
        daysChangedAt: daysChangedAt && new Date(daysChangedAt).toISOString(),
        ...waitingState(
          { ...row, sentAt },
          answerDueOn(officeToday(sentAt), startsOn),
          today
        ),
      }
      return {
        summary,
        employeeId: row.employeeId,
        managerId: row.managerId,
        managerApprovedBy: row.managerApprovedBy,
        canManagerAnswer: row.canManagerAnswer,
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
    const mayDecide = await canDecideForTeam(
      tx,
      actor,
      request.employeeId,
      today
    )
    // Say "not found" so that nobody learns about other people's requests.
    if (!isMine && !mayDecide) throw new Refusal("not_found")

    const [found] = await findLeaveRequests(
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
      ...found.summary,
      ...(team && { alsoAway: team }),
      note: leave.note,
      left: type.grant === "none" ? null : balanceOf(entries, type, year),
      isEntered: request.isEntered,
      reason: request.reason,
      decidedByUser: request.decidedBy,
      isMine,
      ...(await decisionDetails(tx, actor, found, request, today)),
      canCancel: await canCancel(tx, actor, request, leave.startsOn, today),
      canShorten: await canShorten(tx, actor, request, leave),
    }
  })
}
