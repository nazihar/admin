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

export type AttendanceDay = {
  date: string
  result: DayResult
  /** Such as "08:59". The last one is empty when there was only one punch. */
  firstAt: string | null
  lastAt: string | null
  /** Minutes after the start of the shift, if that is late. */
  lateMinutes: number | null
  /** Today, once it is too late to come on time: no punch yet. */
  isNotIn: boolean
  /** Minutes from the first punch to the last. */
  minutes: number | null
  /** Approved leave on this day. */
  leave: { typeName: string; halfDay: HalfDay | null } | null
  holiday: string | null
  /** An approved correction, which takes the place of the punches. */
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
    /** Their own request for this day waits for an answer. */
    isWaiting: boolean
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

/** Late is only a mark, so it shows on a day that is otherwise fine. */
export const isLate = ({ result, lateMinutes }: AttendanceDay) =>
  (result === "present" || result === "open") && lateMinutes !== null

/** The rules are in docs/attendance-rules.md. */
export function judgeDay({
  date,
  firstAt,
  lastAt,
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
  "date" | "firstAt" | "leave" | "holiday" | "correctedBy"
> & {
  lastAt: string | null
  times: ShiftTimes
  isWeekend: boolean
  /** More punches may still come for this day. */
  isOpen: boolean
  /** Such as "10:15", only for today and while its punches arrive. */
  timeNow: string | null
  /** Approved work outside the office, where nobody can punch. */
  workedAt: WorkPlace | null
  /** Otherwise every working day without leave counts as present. */
  usesDevice: boolean
}): AttendanceDay {
  const spent = firstAt && lastAt ? minutesOf(lastAt) - minutesOf(firstAt) : 0
  const minutes = spent >= samePunchMinutes ? spent : null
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

  function result(): DayResult {
    if (isFullLeave) return "leave"
    if (holiday !== null) return "holiday"
    if (isWeekend) return "weekend"
    if (workedAt) return workedAt
    if (!usesDevice) return "present"
    if (isOpen) return "open"
    if (firstAt === null) return "absent"
    if (minutes === null) return "missing"
    // With half a day of leave, only the other half was left to work.
    return leave || minutes >= times.fullDayHours * 60 ? "present" : "half"
  }

  return {
    date,
    result: result(),
    firstAt,
    lastAt: minutes === null ? null : lastAt,
    lateMinutes: minutesLate(firstAt),
    isNotIn: firstAt === null && isOpen && minutesLate(timeNow) !== null,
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
