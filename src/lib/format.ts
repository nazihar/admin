import type { LeaveDates } from "../../shared/leave-days"
import { officeTimeZone, officeToday } from "../../shared/today"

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

/** The day of a moment in time, as it was at the office. */
export function formatDay(moment: string): string {
  return formatDate(officeToday(new Date(moment)))
}

const momentFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZone: officeTimeZone,
})

/** A moment with its time, as it was at the office. */
export function formatMoment(moment: string): string {
  return momentFormat.format(new Date(moment))
}

/** In the order that the database and JavaScript count them. */
export const weekdays = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
]

export const formatDays = (days: number) =>
  `${days} ${days === 1 ? "day" : "days"}`

/** Such as "4 January 2026, morning" or "4 January 2026 to 6 January 2026". */
export function formatLeave({ startsOn, endsOn, halfDay }: LeaveDates): string {
  if (startsOn !== endsOn) {
    return `${formatDate(startsOn)} to ${formatDate(endsOn)}`
  }
  return halfDay ? `${formatDate(startsOn)}, ${halfDay}` : formatDate(startsOn)
}
