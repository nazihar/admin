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

/** Such as "1 punch" or "1,204 punches". */
export const formatCount = (count: number, one: string, many: string) =>
  `${count.toLocaleString("en-GB")} ${count === 1 ? one : many}`

export const formatDays = (days: number) =>
  `${days} ${days === 1 ? "day" : "days"}`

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
