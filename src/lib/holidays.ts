import { addDays, yearOf } from "../../shared/leave-days"
import type { Holiday } from "../../shared/leave-settings"

export type HolidayPeriod = {
  name: string
  startsOn: string
  endsOn: string
  days: number
}

/** Days in a row with the same name are one holiday. Expects the oldest first. */
export function joinHolidays(holidays: Holiday[]): HolidayPeriod[] {
  const periods: HolidayPeriod[] = []
  for (const { name, date } of holidays) {
    const last = periods.at(-1)
    if (last?.name === name && addDays(last.endsOn, 1) === date) {
      last.endsOn = date
      last.days += 1
    } else {
      periods.push({ name, startsOn: date, endsOn: date, days: 1 })
    }
  }
  return periods
}

/** The year of the next holiday, because in late December this year is over. */
export function yearToShow(holidays: Holiday[], today: string): number {
  const next = holidays.find(({ date }) => date >= today)
  return yearOf(next?.date ?? today)
}
