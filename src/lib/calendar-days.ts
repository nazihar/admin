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
