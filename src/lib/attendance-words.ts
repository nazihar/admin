import type { AttendanceDay } from "../../shared/attendance"
import { formatClock } from "./shifts"
import type { Status } from "./status"

/** Late has its own color, but only on a day that is otherwise fine. */
export const statusOf = ({ result, lateMinutes }: AttendanceDay): Status =>
  result === "present" && lateMinutes !== null ? "late" : result

/** 510 becomes "8 h 30 min". */
export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return [hours > 0 && `${hours} h`, (rest > 0 || hours === 0) && `${rest} min`]
    .filter(Boolean)
    .join(" ")
}

/** Such as "9:05 am to 5:35 pm, 8 h 30 min". */
export function describeDay(day: AttendanceDay): string {
  const { firstAt, lastAt, minutes, lateMinutes, leave, holiday } = day
  const isElsewhere = day.result === "home" || day.result === "visit"
  const isCorrected = day.correctedBy !== null && !isElsewhere
  const times =
    firstAt &&
    (lastAt && minutes !== null
      ? `${formatClock(firstAt)} to ${formatClock(lastAt)}, ${formatMinutes(minutes)}`
      : `Punched at ${formatClock(firstAt)}`)
  const parts = [
    holiday,
    leave && [leave.typeName, leave.halfDay].filter(Boolean).join(", "),
    times,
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
