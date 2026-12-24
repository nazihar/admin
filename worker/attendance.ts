import {
  and,
  asc,
  between,
  desc,
  eq,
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
  employeeShifts,
  holidays,
  leaveRequests,
  leaveTypes,
  punches,
  requests,
  statusHistory,
} from "../db/schema"
import { canView } from "../shared/access"
import {
  addUp,
  judgeDay,
  type AttendanceDay,
  type AttendanceMonth,
  type AttendanceTeam,
} from "../shared/attendance"
import {
  entryOn,
  timesOn,
  type AttendanceSettings,
} from "../shared/attendance-settings"
import { addDays } from "../shared/leave-days"
import { officeTimeZone } from "../shared/today"
import type { Actor } from "./actor"
import { getAttendanceSettings } from "./attendance-settings"
import { waitingCorrections } from "./corrections"
import { currentJobs } from "./current"
import type { Database } from "./database"
import { openRecord, type Context } from "./editing"
import { parseInput } from "./input"
import { getLeaveSettings } from "./leave-settings"
import { Refusal } from "./refusal"

type Person = Pick<typeof employees.$inferSelect, "id" | "joiningDate">

const officeTime = sql`${punches.punchedAt} at time zone ${sql.raw(`'${officeTimeZone}'`)}`
const punchDate = sql<string>`(${officeTime})::date::text`
const clock = (moment: "min" | "max") =>
  sql<string>`to_char(${sql.raw(moment)}(${officeTime}), 'HH24:MI')`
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
  today: string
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
    .where(lte(punches.punchedAt, sql`now()`))
  const openFrom = latest.date ?? first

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
          between(attendanceCorrections.date, first, last)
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
        corrections.get(id)?.map((correction) => [correction.date, correction])
      )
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
          return judgeDay({
            date,
            ...hoursOf(own.get(date), corrected.get(date)),
            times: timesOn(shifts.get(shiftId)!, date),
            leave: leave
              ? {
                  typeName: leave.typeName,
                  halfDay: second ? null : leave.halfDay,
                }
              : null,
            holiday: daysOff.get(date) ?? null,
            isWeekend: weekend.includes(new Date(date).getUTCDay()),
            isOpen: date >= openFrom && !corrected.has(date),
            isHome: corrected.get(date)?.kind === "home",
            correctedBy: corrected.get(date)?.requestId ?? null,
          })
        })
      return [id, days]
    })
  )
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
  return context.db.transaction(async (tx) => {
    const person = await openRecord(tx, context, ["attendance"], canView)
    const settings = await getAttendanceSettings(tx)
    const from = `${month}-01`
    const to = addDays(addDays(from, 31).slice(0, 7) + "-01", -1)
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
      hasTeam: await hasTeam(tx, context.actor, context.today),
    }
  })
}

async function hasTeam(db: Database, actor: Actor, today: string) {
  if (actor.roles.includes("hr")) return true
  if (actor.employeeId === null) return false
  const jobs = currentJobs(db, today)
  const [report] = await db
    .select({ employeeId: jobs.employeeId })
    .from(jobs)
    .where(eq(jobs.managerId, actor.employeeId))
    .limit(1)
  return report !== undefined
}

const dayQuery = z.object({ date: z.iso.date() })

/** One day of everyone for HR, or of the people someone manages. */
export async function getAttendanceTeam(
  db: Database,
  actor: Actor,
  today: string,
  input: unknown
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
    })
    .from(employees)
    .innerJoin(jobs, eq(jobs.employeeId, employees.id))
    .where(isHr ? undefined : eq(jobs.managerId, actor.employeeId!))
    .orderBy(asc(employees.number))
  const settings = await getAttendanceSettings(db)
  const days = await findDays(db, people, settings, date, date, today)
  return {
    date,
    people: people.flatMap(({ id, code, fullName }) => {
      const [day] = days.get(id) ?? []
      return day ? [{ employee: { code, fullName }, day }] : []
    }),
  }
}
