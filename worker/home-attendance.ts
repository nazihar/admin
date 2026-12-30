import { and, eq, gte, lte } from "drizzle-orm"

import { employees, holidays, leaveRequests, requests } from "../db/schema"
import { isLate, type AttendanceDay } from "../shared/attendance"
import {
  isSilent,
  type AttendanceDevice,
  type DeviceConnection,
} from "../shared/attendance-device"
import { timesOn } from "../shared/attendance-settings"
import type { HomeAttendance } from "../shared/home"
import { addDays } from "../shared/leave-days"
import { officeTime } from "../shared/today"
import type { Actor } from "./actor"
import { findDays, getAttendanceTeam } from "./attendance"
import { getAttendanceSettings } from "./attendance-settings"
import { waitingCorrections } from "./corrections"
import type { Database } from "./database"
import { getLeaveSettings } from "./leave-settings"

const nothing: HomeAttendance = {
  today: null,
  missing: null,
  team: null,
  silentSince: null,
}

/** Longer than any holidays, to find the last working day before today. */
const daysBack = 14

/**
 * The part of Home about punches. While no device sends them, nobody can know
 * who is in, so then it stays empty.
 */
export async function getHomeAttendance(
  db: Database,
  actor: Actor,
  today: string,
  connection: Pick<DeviceConnection, "devices"> | null,
  now = new Date()
): Promise<HomeAttendance> {
  // The one that called last comes first.
  const [device] = connection?.devices ?? []
  if (!device) return nothing
  if (isSilent(device, now.getTime())) {
    const isTold =
      (actor.roles.includes("hr") || actor.roles.includes("admin")) &&
      (await shouldCall(db, device, today, now))
    return { ...nothing, silentSince: isTold ? device.seenAt : null }
  }
  return {
    ...nothing,
    ...(await findOwn(db, actor, today, now)),
    team: await countTeam(db, actor, today, now),
  }
}

/** The office may switch it off at night and on days off. */
async function shouldCall(
  db: Database,
  device: AttendanceDevice,
  today: string,
  now: Date
): Promise<boolean> {
  if (!device.punchedAt) return false
  const { weekend } = await getLeaveSettings(db)
  if (weekend.includes(new Date(today).getUTCDay())) return false
  if ((await db.$count(holidays, eq(holidays.date, today))) > 0) return false

  const { shifts, usualShiftId } = await getAttendanceSettings(db)
  const usual = shifts.find(({ id }) => id === usualShiftId)!
  const time = officeTime(now).slice(11, 16)
  const { startsAt, endsAt } = timesOn(usual, today)
  return startsAt <= time && time <= endsAt
}

async function findOwn(
  db: Database,
  { employeeId }: Actor,
  today: string,
  now: Date
): Promise<Pick<HomeAttendance, "today" | "missing">> {
  if (!employeeId) return { today: null, missing: null }

  const people = await db
    .select()
    .from(employees)
    .where(eq(employees.id, employeeId))
  const from = addDays(today, -daysBack)
  const settings = await getAttendanceSettings(db)
  const found = await findDays(db, people, settings, from, today, today, now)
  // The newest first.
  const days = found.get(employeeId) ?? []
  const asked = await askedDays(db, employeeId, from, today)

  const day = days.find(({ date }) => date === today)
  const last = days.find(
    ({ date, result }) =>
      date < today && result !== "weekend" && result !== "holiday"
  )
  return {
    today:
      day && (day.result === "open" || hasApprovedTimes(day))
        ? {
            firstAt: day.firstAt,
            isNotIn: day.isNotIn,
            isAsked: asked(today),
          }
        : null,
    missing:
      last && isIncomplete(last) && !asked(last.date)
        ? { date: last.date, at: last.firstAt }
        : null,
  }
}

const hasApprovedTimes = ({ correctedBy, result }: AttendanceDay) =>
  correctedBy !== null && (result === "present" || result === "half")

/**
 * Before today, also a day that nobody can judge yet: the device works, so no
 * more punches will come for it.
 */
const isIncomplete = ({ result, firstAt, lastAt, parts }: AttendanceDay) =>
  result === "missing" ||
  result === "absent" ||
  (result === "open" &&
    lastAt === null &&
    // Work outside the office needs no punch.
    (firstAt !== null || parts.length === 0))

/** Whether a request for a change or for leave on a day waits. */
async function askedDays(
  db: Database,
  employeeId: string,
  from: string,
  to: string
) {
  const corrections = await waitingCorrections(db, employeeId, from, to)
  const leaves = await db
    .select({ from: leaveRequests.startsOn, to: leaveRequests.endsOn })
    .from(requests)
    .innerJoin(leaveRequests, eq(leaveRequests.requestId, requests.id))
    .where(
      and(
        eq(requests.employeeId, employeeId),
        eq(requests.status, "pending"),
        lte(leaveRequests.startsOn, to),
        gte(leaveRequests.endsOn, from)
      )
    )
  return (date: string) =>
    date in corrections ||
    leaves.some((leave) => leave.from <= date && date <= leave.to)
}

/** The same people and words as on the page about the team's attendance. */
async function countTeam(
  db: Database,
  actor: Actor,
  today: string,
  now: Date
): Promise<HomeAttendance["team"]> {
  if (!actor.roles.includes("hr") && !actor.employeeId) return null

  const team = await getAttendanceTeam(db, actor, today, { date: today }, now)
  const days = team.people.map(({ day }) => day)
  // Nobody punches on a day off.
  if (!days.some(({ result }) => result === "open")) return null
  return {
    notIn: days.filter(({ isNotIn }) => isNotIn).length,
    late: days.filter(isLate).length,
    expected: days.filter(
      ({ result, firstAt, isNotIn }) =>
        result === "open" && firstAt === null && !isNotIn
    ).length,
  }
}
