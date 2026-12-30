import type { ShiftTimes } from "./attendance-settings"
import type { PersonLink } from "./employees"
import type { HalfDay } from "./leave-days"
import type { WorkPlace } from "./requests"

/**
 * What a day came to. "missing" has only one punch, so the hours are unknown.
 * "open" can't be judged yet, because its punches may still come.
 */
export const dayResults = [
  "present",
  "home",
  "visit",
  "half",
  "absent",
  "missing",
  "leave",
  "holiday",
  "weekend",
  "open",
] as const
export type DayResult = (typeof dayResults)[number]

/** Approved work outside the office for part of a day. */
export type OutsidePart = {
  requestId: string
  place: WorkPlace
  /** Such as "09:00". */
  startedAt: string
  endedAt: string
}

export type AttendanceDay = {
  date: string
  result: DayResult
  /** Such as "08:59". The last one is empty when there was only one punch. */
  firstAt: string | null
  lastAt: string | null
  /** The earliest first. They count together with the time in the office. */
  parts: OutsidePart[]
  /** Minutes after the start of the shift, if that is late. */
  lateMinutes: number | null
  /** Today, once it is too late to come on time: no punch yet. */
  isNotIn: boolean
  /**
   * From the first punch to the last, together with the parts outside. Time
   * that is in both counts once. Empty if nothing is known.
   */
  minutes: number | null
  /** Approved leave on this day. */
  leave: { typeName: string; halfDay: HalfDay | null } | null
  holiday: string | null
  /** An approved request about the hours or the place of the whole day. */
  correctedBy: string | null
}

/** Days of each kind. Halves are possible. */
export type AttendanceTotals = {
  present: number
  absent: number
  leave: number
  missing: number
  late: number
}

export type AttendanceMonth = {
  employee: PersonLink
  month: string
  /** The working hours on the last of these days. */
  shift: { name: string } & ShiftTimes
  /** The requests of the person that wait for an answer, by date. */
  waiting: Record<string, string>
  /** Newest first, without days in the future or outside the employment. */
  days: AttendanceDay[]
  totals: AttendanceTotals
  /** HR may correct everyone's days except their own. */
  canCorrect: boolean
}

export type AttendanceTeam = {
  date: string
  people: {
    employee: PersonLink
    department: string
    day: AttendanceDay
  }[]
}

export type AttendanceReportPart = {
  /** People who had no counted day in the month are left out. */
  people: {
    employee: PersonLink
    /** Where they work today. */
    department: string | null
    days: AttendanceDay[]
    totals: AttendanceTotals
  }[]
  /** Ask for the part after this one. Empty for the last part. */
  next: number | null
}

/** People can ask to correct a day for this long, and plan work elsewhere. */
export const daysToCorrect = 30
/** The same for HR, who can also enter leave this late, such as from paper. */
export const daysToEnter = 90

/** Punches this close together are one visit to the device. */
const samePunchMinutes = 5

export const minutesOf = (clock: string) =>
  Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5))

/** The minutes that any of these times cover. */
function coveredMinutes(times: { startedAt: string; endedAt: string }[]) {
  let covered = 0
  let until = 0
  for (const { startedAt, endedAt } of times.toSorted((one, other) =>
    one.startedAt.localeCompare(other.startedAt)
  )) {
    const end = minutesOf(endedAt)
    covered += Math.max(0, end - Math.max(until, minutesOf(startedAt)))
    until = Math.max(until, end)
  }
  return covered
}

/** Late is only a mark, so it shows on a day that is otherwise fine. */
export const isLate = ({ result, lateMinutes }: AttendanceDay) =>
  (result === "present" || result === "open") && lateMinutes !== null

/** The rules are in docs/attendance-rules.md. */
export function judgeDay({
  date,
  firstAt,
  lastAt,
  parts,
  times,
  leave,
  holiday,
  isWeekend,
  isOpen,
  timeNow,
  workedAt,
  usesDevice,
  correctedBy,
}: Pick<
  AttendanceDay,
  "date" | "firstAt" | "parts" | "leave" | "holiday" | "correctedBy"
> & {
  lastAt: string | null
  times: ShiftTimes
  isWeekend: boolean
  /** More punches may still come for this day. */
  isOpen: boolean
  /** Such as "10:15", only for today and while its punches arrive. */
  timeNow: string | null
  /** Approved work outside the office for the whole day. */
  workedAt: WorkPlace | null
  /** Otherwise every working day without leave counts as present. */
  usesDevice: boolean
}): AttendanceDay {
  const spent = firstAt && lastAt ? minutesOf(lastAt) - minutesOf(firstAt) : 0
  const hasLeft = spent >= samePunchMinutes
  const worked = [
    ...(firstAt && lastAt && hasLeft
      ? [{ startedAt: firstAt, endedAt: lastAt }]
      : []),
    ...parts,
  ]
  const minutes = worked.length > 0 ? coveredMinutes(worked) : null
  const isWorkday = !isWeekend && holiday === null
  const isFullLeave = leave !== null && leave.halfDay === null

  // Someone with the morning off comes later, so that is not late.
  const canBeLate =
    !workedAt &&
    usesDevice &&
    isWorkday &&
    !isFullLeave &&
    leave?.halfDay !== "morning"
  const minutesLate = (time: string | null) => {
    if (!canBeLate || !time) return null
    const late = minutesOf(time) - minutesOf(times.startsAt)
    return late > times.graceMinutes ? late : null
  }
  // A day can start outside the office. Until it is over, only a punch shows
  // that it started, because a part can still be ahead.
  const startedAt =
    firstAt === null && isOpen
      ? null
      : ([firstAt, ...parts.map((part) => part.startedAt)]
          .filter((time) => time !== null)
          .sort()
          .at(0) ?? null)
  const isOutside = parts.some(
    (part) => timeNow !== null && part.startedAt <= timeNow
  )

  function result(): DayResult {
    if (isFullLeave) return "leave"
    if (holiday !== null) return "holiday"
    if (isWeekend) return "weekend"
    if (workedAt) return workedAt
    if (!usesDevice) return "present"
    if (isOpen) return "open"
    if (minutes === null) return firstAt === null ? "absent" : "missing"
    // With half a day of leave, only the other half was left to work.
    if (leave || minutes >= times.fullDayHours * 60) return "present"
    // With only one punch, there may have been more than these hours.
    return firstAt !== null && !hasLeft ? "missing" : "half"
  }

  return {
    date,
    result: result(),
    firstAt,
    lastAt: hasLeft ? lastAt : null,
    parts,
    lateMinutes: minutesLate(startedAt),
    isNotIn:
      firstAt === null && isOpen && !isOutside && minutesLate(timeNow) !== null,
    minutes,
    leave,
    holiday,
    correctedBy,
  }
}

export function addUp(days: AttendanceDay[]): AttendanceTotals {
  const totals = { present: 0, absent: 0, leave: 0, missing: 0, late: 0 }
  for (const { result, leave, lateMinutes } of days) {
    if (result === "leave") totals.leave += 1
    if (result === "half") {
      totals.present += 0.5
      totals.absent += 0.5
    }
    const kind = result === "home" || result === "visit" ? "present" : result
    if (kind === "present" || kind === "absent" || kind === "missing") {
      // The other half of the day is leave.
      totals[kind] += leave ? 0.5 : 1
      if (leave) totals.leave += 0.5
    }
    if (lateMinutes !== null) totals.late += 1
  }
  return totals
}
