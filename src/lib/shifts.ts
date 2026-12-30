import type { Shift, ShiftTimes } from "../../shared/attendance-settings"
import { formatClock, formatWorked } from "../../shared/format-date"

export { formatClock, formatWorked }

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
