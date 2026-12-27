import { addDays } from "../../shared/leave-days"

// The calendar works with dates in this computer's own time zone.

/** The calendar's day for a date such as "2026-02-28". */
export const toDay = (date: string) => new Date(`${date}T00:00:00`)

/** The date of one of the calendar's days, such as "2026-02-28". */
export const toDate = (day: Date) =>
  [
    day.getFullYear(),
    String(day.getMonth() + 1).padStart(2, "0"),
    String(day.getDate()).padStart(2, "0"),
  ].join("-")

/** The weeks of a month such as "2026-02", from Sunday to Saturday. */
export function weeksOf(month: string): string[][] {
  const first = `${month}-01`
  const start = addDays(first, -new Date(first).getUTCDay())
  const weeks: string[][] = []
  for (let day = start; day.slice(0, 7) <= month; day = addDays(day, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, index) => addDays(day, index)))
  }
  return weeks
}
