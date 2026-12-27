export type OfficeDays = {
  /** Days of the week, where 0 is Sunday. */
  weekend: readonly number[]
  holidays: ReadonlySet<string>
}

const asDay = (date: string) => new Date(`${date}T00:00:00Z`)
const asDate = (day: Date) => day.toISOString().slice(0, 10)

export function addDays(date: string, days: number): string {
  const day = asDay(date)
  day.setUTCDate(day.getUTCDate() + days)
  return asDate(day)
}

/** How many days after the first date the other one is. */
export const daysBetween = (first: string, other: string) =>
  (asDay(other).getTime() - asDay(first).getTime()) / 86_400_000

/** From 29 February, a year without that day gives 1 March. */
export function addYears(date: string, years: number): string {
  const day = asDay(date)
  day.setUTCFullYear(day.getUTCFullYear() + years)
  return asDate(day)
}

export const yearOf = (date: string) => Number(date.slice(0, 4))

/** The dates from the first to the last that are working days. */
export function workingDates(
  first: string,
  last: string,
  { weekend, holidays }: OfficeDays
): string[] {
  const dates: string[] = []
  for (let date = first; date <= last; date = addDays(date, 1)) {
    if (!weekend.includes(asDay(date).getUTCDay()) && !holidays.has(date)) {
      dates.push(date)
    }
  }
  return dates
}

/** Days earned for the days worked, rounded up to the next half. */
export const earnedDays = (worked: number, workDaysPerDay: number) =>
  Math.ceil((worked / workDaysPerDay) * 2) / 2

/**
 * What a yearly type gives someone in a year. In the year of joining it can be
 * a part, for the months left including the first, rounded up to the next half.
 */
export function yearlyDays(
  type: { daysPerYear: number; partFirstYear: boolean },
  joiningDate: string,
  year: number
): number {
  if (year < yearOf(joiningDate)) return 0
  if (!type.partFirstYear || year > yearOf(joiningDate)) return type.daysPerYear
  return Math.ceil((type.daysPerYear * 2 * monthsLeft(joiningDate)) / 12) / 2
}

/** The months left in the year of a date, including its own. */
export const monthsLeft = (date: string) => 13 - Number(date.slice(5, 7))

export const halfDays = ["morning", "afternoon"] as const
export type HalfDay = (typeof halfDays)[number]

export type LeaveDates = {
  startsOn: string
  endsOn: string
  /** Only for leave of a single day. */
  halfDay: HalfDay | null
}

/** How many days a leave uses up in each calendar year, such as { 2026: 3 }. */
export function leaveDaysByYear(
  { startsOn, endsOn, halfDay }: LeaveDates,
  countsDaysOff: boolean,
  office: OfficeDays
): Record<string, number> {
  const dates = workingDates(
    startsOn,
    endsOn,
    countsDaysOff ? { weekend: [], holidays: new Set() } : office
  )
  const byYear: Record<string, number> = {}
  for (const date of dates) {
    const year = yearOf(date)
    byYear[year] = (byYear[year] ?? 0) + (halfDay ? 0.5 : 1)
  }
  return byYear
}

export const sumDays = (byYear: Record<string, number>) =>
  Object.values(byYear).reduce((sum, days) => sum + days, 0)

/**
 * The Labour Act gives seven days to answer, or until two days before the
 * leave if that is sooner.
 */
export function answerDueOn(sentOn: string, startsOn: string): string {
  const [soonest] = [addDays(sentOn, 7), addDays(startsOn, -2)].sort()
  return soonest < sentOn ? sentOn : soonest
}

/**
 * The manager and HR both answer in that time, so the manager gets the first
 * half, and at least the day it was sent, also for leave that starts at once.
 * From this day HR can answer without them.
 */
export function managerDueOn(sentOn: string, dueOn: string): string {
  const days = (Date.parse(dueOn) - Date.parse(sentOn)) / (24 * 3600 * 1000)
  return addDays(sentOn, Math.max(1, Math.ceil(days / 2)))
}
