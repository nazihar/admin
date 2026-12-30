import {
  isLate,
  type AttendanceDay,
  type OutsidePart,
} from "../../shared/attendance"
import type { WorkPlace } from "../../shared/requests"
import { formatClock, formatWorked } from "./shifts"
import type { Status } from "./status"

/** Late and "not in yet" say more than that today isn't over. */
export const statusOf = (day: AttendanceDay): Status =>
  isLate(day) ? "late" : day.isNotIn ? "notIn" : day.result

/** 510 becomes "8 h 30 min". */
export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return [hours > 0 && `${hours} h`, (rest > 0 || hours === 0) && `${rest} min`]
    .filter(Boolean)
    .join(" ")
}

const placeWords: Record<WorkPlace, string> = {
  home: "Home",
  visit: "Field work",
}

/** Such as "Field work 9:00 am to 11:00 am". */
export const describePart = ({ place, startedAt, endedAt }: OutsidePart) =>
  `${placeWords[place]} ${formatWorked(startedAt, endedAt)}`

/** The time in the office and outside, in the order of the day. */
function describeHours({
  firstAt,
  lastAt,
  parts,
  minutes,
}: AttendanceDay): string | null {
  const hours =
    firstAt && lastAt && minutes !== null && formatWorked(firstAt, lastAt)
  if (parts.length === 0) {
    if (!firstAt) return null
    return hours
      ? `${hours}, ${formatMinutes(minutes!)}`
      : `Punched at ${formatClock(firstAt)}`
  }
  const places = parts.map((part) => ({
    from: part.startedAt,
    words: describePart(part),
  }))
  if (firstAt) {
    const words = hours
      ? `Office ${hours}`
      : `punched at ${formatClock(firstAt)}`
    places.push({ from: firstAt, words })
  }
  const inOrder = places
    .sort((one, other) => one.from.localeCompare(other.from))
    .map(({ words }) => words)
    .join(", ")
  return `${inOrder[0].toUpperCase()}${inOrder.slice(1)}. ${formatMinutes(minutes ?? 0)} in all`
}

/**
 * Such as "9:05 am to 5:35 pm, 8 h 30 min", or "Office 9:00 am to 1:00 pm, Home
 * 4:00 pm to 8:00 pm. 8 h in all".
 */
export function describeDay(day: AttendanceDay): string {
  const { lateMinutes, leave, holiday } = day
  const isElsewhere = day.result === "home" || day.result === "visit"
  const isCorrected = day.correctedBy !== null && !isElsewhere
  const parts = [
    holiday,
    leave && [leave.typeName, leave.halfDay].filter(Boolean).join(", "),
    describeHours(day),
    lateMinutes !== null && `${formatMinutes(lateMinutes)} late`,
    isCorrected && "Corrected",
  ].filter(Boolean)
  if (parts.length > 0) return parts.join(". ")
  if (isElsewhere) return "Approved"
  // Only someone who doesn't have to punch is present without it.
  return day.result === "present"
    ? "Doesn't use the attendance device"
    : "No punches"
}
