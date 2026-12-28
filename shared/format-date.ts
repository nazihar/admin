import type { LeaveDates } from "./leave-days"

const dayFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
})

/** 2026-01-04 becomes 4 January 2026, on any computer in any time zone. */
export function formatDate(date: string): string {
  return dayFormat.format(new Date(`${date}T00:00:00Z`))
}

/** Such as "4 January 2026, morning" or "4 to 6 January 2026". */
export function formatLeave({ startsOn, endsOn, halfDay }: LeaveDates): string {
  const last = formatDate(endsOn)
  if (startsOn === endsOn) return halfDay ? `${last}, ${halfDay}` : last

  // Leave out of the first day what the last day already says.
  const [day, month, year] = formatDate(startsOn).split(" ")
  const [, lastMonth, lastYear] = last.split(" ")
  if (year !== lastYear) return `${day} ${month} ${year} to ${last}`
  return month === lastMonth
    ? `${day} to ${last}`
    : `${day} ${month} to ${last}`
}
