export const manyReveals = 10
const hour = 60 * 60 * 1000

export type Reveal = { at: Date; number: string }

/**
 * The most different ID numbers seen within any one hour, and when that hour
 * ended. Looking at the same number again doesn't count.
 */
export function busiestHour(reveals: Reveal[]): { count: number; at: Date } {
  const sorted = [...reveals].sort((a, b) => a.at.getTime() - b.at.getTime())
  const seen = new Map<string, number>()
  let first = 0
  let busiest = { count: 0, at: new Date(0) }
  for (const { at, number } of sorted) {
    seen.set(number, (seen.get(number) ?? 0) + 1)
    while (at.getTime() - sorted[first].at.getTime() >= hour) {
      const old = sorted[first].number
      const left = (seen.get(old) ?? 0) - 1
      if (left > 0) seen.set(old, left)
      else seen.delete(old)
      first++
    }
    // On a tie the later hour wins, because it is the news.
    if (seen.size >= busiest.count) busiest = { count: seen.size, at }
  }
  return busiest
}
