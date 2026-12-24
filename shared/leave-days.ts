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
