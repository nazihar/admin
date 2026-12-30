import {
  and,
  asc,
  between,
  desc,
  eq,
  gt,
  gte,
  inArray,
  lte,
  max,
  sql,
} from "drizzle-orm"
import { z } from "zod"

import {
  employees,
  attendanceCorrections,
  deviceUse,
  departments,
  employeeShifts,
  holidays,
  leaveRequests,
  leaveTypes,
  punches,
  requests,
  statusHistory,
  activityLog,
} from "../db/schema"
import { canView } from "../shared/access"
import {
  addUp,
  judgeDay,
  type AttendanceDay,
  type AttendanceMonth,
  type AttendanceReportPart,
  type AttendanceTeam,
  type OutsidePart,
} from "../shared/attendance"
import {
  entryOn,
  timesOn,
  type AttendanceSettings,
} from "../shared/attendance-settings"
import { addDays } from "../shared/leave-days"
import type { CorrectionKind } from "../shared/requests"
import { officeTime, officeTimeZone } from "../shared/today"
import { requireHr, type Actor } from "./actor"
import { getAttendanceSettings } from "./attendance-settings"
import {
  daysWithin,
  isPart,
  overlap,
  touchesDays,
  waitingCorrections,
} from "./corrections"
import { currentJobs } from "./current"
import type { Database } from "./database"
import { openRecord, type Context } from "./editing"
import { parseInput } from "./input"
import { getLeaveSettings } from "./leave-settings"
import { Refusal } from "./refusal"
import { canDecideAsHr } from "./requests"

type Person = Pick<typeof employees.$inferSelect, "id" | "joiningDate">

const punchTime = sql`${punches.punchedAt} at time zone ${sql.raw(`'${officeTimeZone}'`)}`
const punchDate = sql<string>`(${punchTime})::date::text`
const clock = (moment: "min" | "max") =>
  sql<string>`to_char(${sql.raw(moment)}(${punchTime}), 'HH24:MI')`
const startOf = (date: string) =>
  sql`${date}::timestamp at time zone ${officeTimeZone}`

function byPerson<T extends { employeeId: string }>(rows: T[]) {
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const group = groups.get(row.employeeId)
    if (group) group.push(row)
    else groups.set(row.employeeId, [row])
  }
  return groups
}

/**
 * Works out the days of some people from their punches, shifts and leave.
 * Nothing is saved, so a correction anywhere shows at once. Newest first.
 */
export async function findDays(
  db: Database,
  people: Person[],
  settings: AttendanceSettings,
  from: string,
  to: string,
  today: string,
  now = new Date()
): Promise<Map<string, AttendanceDay[]>> {
  const ids = people.map(({ id }) => id)
  const first = from > settings.startsOn ? from : settings.startsOn
  const last = to < today ? to : today
  if (ids.length === 0 || first > last) {
    return new Map(ids.map((id) => [id, []]))
  }

  // Punches can arrive days later with a file. Until a later day has punches,
  // nobody is absent on this one.
  const [latest] = await db
    .select({
      date: sql<
        string | null
      >`(${max(punches.punchedAt)} at time zone ${officeTimeZone})::date::text`,
    })
    .from(punches)
    .where(lte(punches.punchedAt, now))
  const openFrom = latest.date ?? first
  const [dateNow, timeNow] = officeTime(now).split(" ")

  const punched = byPerson(
    await db
      .select({
        employeeId: sql<string>`${punches.employeeId}`,
        date: punchDate,
        firstAt: clock("min"),
        lastAt: clock("max"),
      })
      .from(punches)
      .where(
        and(
          inArray(punches.employeeId, ids),
          // A device's clock can be ahead.
          lte(punches.punchedAt, now),
          gte(punches.punchedAt, startOf(first)),
          sql`${punches.punchedAt} < ${startOf(addDays(last, 1))}`
        )
      )
      .groupBy(punches.employeeId, punchDate)
  )
  const ownShifts = byPerson(
    await db
      .select()
      .from(employeeShifts)
      .where(inArray(employeeShifts.employeeId, ids))
      .orderBy(desc(employeeShifts.effectiveFrom))
  )
  const uses = byPerson(
    await db
      .select()
      .from(deviceUse)
      .where(inArray(deviceUse.employeeId, ids))
      .orderBy(desc(deviceUse.effectiveFrom))
  )
  const statuses = byPerson(
    await db
      .select({
        employeeId: statusHistory.employeeId,
        effectiveFrom: statusHistory.effectiveFrom,
        status: statusHistory.status,
      })
      .from(statusHistory)
      .where(inArray(statusHistory.employeeId, ids))
      .orderBy(desc(statusHistory.effectiveFrom))
  )
  const leaves = byPerson(
    await db
      .select({
        employeeId: requests.employeeId,
        typeName: leaveTypes.name,
        startsOn: leaveRequests.startsOn,
        endsOn: leaveRequests.endsOn,
        halfDay: leaveRequests.halfDay,
      })
      .from(requests)
      .innerJoin(leaveRequests, eq(leaveRequests.requestId, requests.id))
      .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.typeId))
      .where(
        and(
          inArray(requests.employeeId, ids),
          eq(requests.status, "approved"),
          lte(leaveRequests.startsOn, last),
          gte(leaveRequests.endsOn, first)
        )
      )
  )
  const corrections = byPerson(
    await db
      .select({
        employeeId: requests.employeeId,
        requestId: requests.id,
        kind: attendanceCorrections.kind,
        date: attendanceCorrections.date,
        endsOn: attendanceCorrections.endsOn,
        startedAt: attendanceCorrections.startedAt,
        endedAt: attendanceCorrections.endedAt,
      })
      .from(requests)
      .innerJoin(
        attendanceCorrections,
        eq(attendanceCorrections.requestId, requests.id)
      )
      .where(
        and(
          inArray(requests.employeeId, ids),
          eq(requests.status, "approved"),
          touchesDays(first, last)
        )
      )
      // The last answer counts.
      .orderBy(asc(requests.decidedAt))
  )
  const daysOff = new Map(
    (
      await db
        .select()
        .from(holidays)
        .where(between(holidays.date, first, last))
    ).map(({ date, name }) => [date, name])
  )
  const { weekend } = await getLeaveSettings(db)
  const shifts = new Map(settings.shifts.map((shift) => [shift.id, shift]))

  const dates: string[] = []
  for (let date = last; date >= first; date = addDays(date, -1))
    dates.push(date)

  return new Map(
    people.map(({ id, joiningDate }) => {
      const own = new Map(punched.get(id)?.map((day) => [day.date, day]))
      const corrected = new Map(
        corrections
          .get(id)
          ?.filter((correction) => !isPart(correction))
          .flatMap((correction) =>
            daysWithin(correction, first, last).map((day) => [day, correction])
          )
      )
      const parts = partsByDate(corrections.get(id) ?? [])
      const days = dates
        .filter(
          (date) =>
            date >= joiningDate &&
            entryOn(statuses.get(id) ?? [], date)?.status !== "left"
        )
        .map((date) => {
          const shiftId =
            entryOn(ownShifts.get(id) ?? [], date)?.shiftId ??
            settings.usualShiftId
          // Two leaves on one day are two halves, which make a whole day.
          const [leave, second] = (leaves.get(id) ?? []).filter(
            ({ startsOn, endsOn }) => startsOn <= date && date <= endsOn
          )
          const correction = corrected.get(date)
          return judgeDay({
            date,
            ...hoursOf(own.get(date), correction),
            parts: parts.get(date) ?? [],
            times: timesOn(shifts.get(shiftId)!, date),
            leave: leave
              ? {
                  typeName: leave.typeName,
                  halfDay: second ? null : leave.halfDay,
                }
              : null,
            holiday: daysOff.get(date) ?? null,
            isWeekend: weekend.includes(new Date(date).getUTCDay()),
            // Approved times without an end leave the last punch to come.
            isOpen:
              date >= openFrom &&
              (!correction ||
                (correction.kind === "times" && correction.endedAt === null)),
            timeNow:
              date === dateNow && date === latest.date
                ? timeNow.slice(0, 5)
                : null,
            workedAt: placeOf(correction?.kind),
            usesDevice: entryOn(uses.get(id) ?? [], date)?.usesDevice ?? true,
            correctedBy: correction?.requestId ?? null,
          })
        })
      return [id, days]
    })
  )
}

const placeOf = (kind: CorrectionKind | undefined) =>
  kind === undefined || kind === "times" ? null : kind

type Correction = Pick<
  typeof attendanceCorrections.$inferSelect,
  "requestId" | "kind" | "date" | "startedAt" | "endedAt"
>

/**
 * The approved parts of days outside the office, the earliest first. A later
 * answer takes the place of parts that it overlaps, so a wrong time can be
 * corrected. Expects the oldest answer first.
 */
function partsByDate(corrections: Correction[]) {
  const byDate = new Map<string, OutsidePart[]>()
  const found = corrections.filter(isPart)
  for (const [index, part] of found.entries()) {
    const isReplaced = found
      .slice(index + 1)
      .some((later) => later.date === part.date && overlap(later, part))
    if (isReplaced) continue
    const { requestId, kind, date, startedAt, endedAt } = part
    const parts = byDate.get(date) ?? []
    parts.push({
      requestId,
      place: kind,
      startedAt: startedAt.slice(0, 5),
      endedAt: endedAt.slice(0, 5),
    })
    byDate.set(date, parts)
  }
  for (const parts of byDate.values()) {
    parts.sort((one, other) => one.startedAt.localeCompare(other.startedAt))
  }
  return byDate
}

/** Approved times take the place of the punches. */
function hoursOf(
  punched: { firstAt: string; lastAt: string } | undefined,
  corrected: { startedAt: string | null; endedAt: string | null } | undefined
) {
  return {
    firstAt: corrected?.startedAt?.slice(0, 5) ?? punched?.firstAt ?? null,
    lastAt: corrected?.endedAt?.slice(0, 5) ?? punched?.lastAt ?? null,
  }
}

const monthQuery = z.object({
  month: z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/),
})

/** The month of one person, for themselves, their manager and HR. */
export async function getAttendanceMonth(
  context: Context,
  input: unknown
): Promise<AttendanceMonth> {
  const { month } = parseInput(monthQuery, input)
  const [from, to] = monthEnds(month)
  return context.db.transaction(async (tx) => {
    const person = await openRecord(tx, context, ["attendance"], canView)
    const settings = await getAttendanceSettings(tx)
    const found = await findDays(
      tx,
      [person],
      settings,
      from,
      to,
      context.today
    )
    const days = found.get(person.id)!

    const shiftOn = to < context.today ? to : context.today
    const own = await tx
      .select()
      .from(employeeShifts)
      .where(eq(employeeShifts.employeeId, person.id))
      .orderBy(desc(employeeShifts.effectiveFrom))
    const shiftId = entryOn(own, shiftOn)?.shiftId ?? settings.usualShiftId
    const shift = settings.shifts.find(({ id }) => id === shiftId)!
    return {
      employee: { code: person.code, fullName: person.fullName },
      month,
      shift: { name: shift.name, ...timesOn(shift, shiftOn) },
      waiting: await waitingCorrections(tx, person.id, from, to),
      days,
      totals: addUp(days),
      canCorrect:
        context.actor.employeeId !== person.id &&
        (await canDecideAsHr(tx, context.actor, person.id)),
    }
  })
}

/** The first and the last day of a month such as "2026-02". */
function monthEnds(month: string): [first: string, last: string] {
  const first = `${month}-01`
  const nextMonth = addDays(first, 31).slice(0, 7)
  return [first, addDays(`${nextMonth}-01`, -1)]
}

const dayQuery = z.object({ date: z.iso.date() })

/** One day of everyone for HR, or of the people someone manages. */
export async function getAttendanceTeam(
  db: Database,
  actor: Actor,
  today: string,
  input: unknown,
  now = new Date()
): Promise<AttendanceTeam> {
  const { date } = parseInput(dayQuery, input)
  const isHr = actor.roles.includes("hr")
  if (!isHr && actor.employeeId === null) throw new Refusal("not_allowed")

  const jobs = currentJobs(db, today)
  const people = await db
    .select({
      id: employees.id,
      code: employees.code,
      fullName: employees.fullName,
      joiningDate: employees.joiningDate,
      department: departments.name,
    })
    .from(employees)
    .innerJoin(jobs, eq(jobs.employeeId, employees.id))
    .innerJoin(departments, eq(departments.id, jobs.departmentId))
    .where(isHr ? undefined : eq(jobs.managerId, actor.employeeId!))
    .orderBy(asc(employees.number))
  const settings = await getAttendanceSettings(db)
  const days = await findDays(db, people, settings, date, date, today, now)
  return {
    date,
    people: people.flatMap(({ id, code, fullName, department }) => {
      const [day] = days.get(id) ?? []
      const employee = { code, fullName }
      return day ? [{ employee, department, day }] : []
    }),
  }
}

/** Few enough to work out within the time that a request has. */
const peopleInPart = 25

const reportQuery = z.strictObject({
  ...monthQuery.shape,
  /** The last employee number of the part before. */
  after: z.int().min(0).nullable(),
})

/** Everyone's month, for HR, in parts. Opening it is written to the log. */
export async function getAttendanceReport(
  db: Database,
  actor: Actor,
  today: string,
  input: unknown
): Promise<AttendanceReportPart> {
  requireHr(actor)
  const { month, after } = parseInput(reportQuery, input)
  const [from, to] = monthEnds(month)

  const jobs = currentJobs(db, today)
  const people = await db
    .select({
      id: employees.id,
      number: employees.number,
      code: employees.code,
      fullName: employees.fullName,
      joiningDate: employees.joiningDate,
      department: departments.name,
    })
    .from(employees)
    .leftJoin(jobs, eq(jobs.employeeId, employees.id))
    .leftJoin(departments, eq(departments.id, jobs.departmentId))
    .where(after === null ? undefined : gt(employees.number, after))
    .orderBy(asc(employees.number))
    .limit(peopleInPart)
  const settings = await getAttendanceSettings(db)
  const found = await findDays(db, people, settings, from, to, today)
  if (after === null) {
    await db.insert(activityLog).values({
      actorId: actor.userId,
      action: "attendance.reported",
      details: { month },
    })
  }
  return {
    people: people.flatMap(({ id, code, fullName, department }) => {
      const days = found.get(id)!
      return days.length > 0
        ? [
            {
              employee: { code, fullName },
              department,
              days,
              totals: addUp(days),
            },
          ]
        : []
    }),
    next: people.length === peopleInPart ? people.at(-1)!.number : null,
  }
}
