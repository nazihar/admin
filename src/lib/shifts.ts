import type { Shift, ShiftTimes } from "../../shared/attendance-settings"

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

/** Such as "9:00 am to 6:00 pm. Late after 10 minutes, full day from 6 hours." */
export function describeTimes(times: ShiftTimes): string {
  const { startsAt, endsAt, graceMinutes, fullDayHours } = times
  return `${formatClock(startsAt)} to ${formatClock(endsAt)}. Late after ${graceMinutes} minutes, full day from ${fullDayHours} hours.`
}

/** The shifts in use, and the one that is chosen already. */
export const shiftOptions = (shifts: Shift[], chosen?: string) =>
  shifts
    .filter(({ id, active }) => active || id === chosen)
    .map(({ id, name }) => ({ value: id, label: name }))
