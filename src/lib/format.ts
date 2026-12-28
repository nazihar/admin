import { formatDate } from "../../shared/format-date"
import type { LeaveDates } from "../../shared/leave-days"
import { officeTimeZone, officeToday } from "../../shared/today"

export { formatDate }

/** The day of a moment in time, as it was at the office. */
export function formatDay(moment: string): string {
  return formatDate(officeToday(new Date(moment)))
}

/** Such as "4 January", where the year is clear. */
export const formatShortDate = (date: string) =>
  formatDate(date).replace(/ \d{4}$/, "")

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

const timeFormat = new Intl.DateTimeFormat("en-GB", {
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZone: officeTimeZone,
})

/** Such as "1:12 pm", as it is at the office. */
export const formatTime = (moment: Date) => timeFormat.format(moment)

/** Such as "2 hours ago". From the next day on, it is the moment itself. */
export function formatAgo(moment: string, now = new Date()): string {
  const minutes = Math.floor((now.getTime() - Date.parse(moment)) / 60_000)
  if (minutes < 1) return "Just now"
  if (minutes < 60) return `${formatCount(minutes, "minute", "minutes")} ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${formatCount(hours, "hour", "hours")} ago`
  return formatMoment(moment)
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

const takaFormat = new Intl.NumberFormat("en-IN")

/** Such as "1,25,000 taka", grouped as people here write it. */
export const formatTaka = (amount: number) =>
  `${takaFormat.format(amount)} taka`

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
