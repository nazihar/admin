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

/** "13:05" becomes 1:05 pm. */
export function formatClock(time: string): string {
  const [hours, minutes] = time.split(":")
  const hour = Number(hours)
  return `${hour % 12 || 12}:${minutes} ${hour < 12 ? "am" : "pm"}`
}

/** Such as "9:00 am to 6:00 pm", or "from 9:00 am" if the day isn't over. */
export const formatWorked = (startedAt: string, endedAt: string | null) =>
  endedAt
    ? `${formatClock(startedAt)} to ${formatClock(endedAt)}`
    : `from ${formatClock(startedAt)}`
