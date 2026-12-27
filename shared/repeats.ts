import { addDays } from "./leave-days"

export const taskRepeats = ["day", "week", "month", "year"] as const
/** "day" is every working day. */
export type TaskRepeat = (typeof taskRepeats)[number]

/** The same day some months later, or the last one of a shorter month. */
export function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split("-").map(Number)
  const last = new Date(Date.UTC(year, month + months, 0))
  last.setUTCDate(Math.min(day, last.getUTCDate()))
  return last.toISOString().slice(0, 10)
}

/** No break is longer than this. */
const mostDaysOff = 60

/**
 * When a repeating task comes back: the first of its days after the last one
 * that isn't already over. They count from the first day, so that a task for
 * the 31st goes back to the 31st after a shorter month.
 */
export function nextDay(
  repeats: TaskRepeat,
  first: string,
  last: string,
  today: string,
  isDayOff: (date: string) => boolean
): string {
  const earliest = [addDays(last, 1), today].sort()[1]
  if (repeats === "day") {
    for (let days = 0; days < mostDaysOff; days += 1) {
      const date = addDays(earliest, days)
      if (!isDayOff(date)) return date
    }
    return earliest
  }
  const stepped = (times: number) =>
    repeats === "week"
      ? addDays(first, 7 * times)
      : addMonths(first, repeats === "month" ? times : 12 * times)
  let times = 1
  while (stepped(times) < earliest) times += 1
  return stepped(times)
}
