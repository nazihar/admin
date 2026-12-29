import { expect, it } from "vitest"

import { usageStatus, usedWords } from "./limits"

it("says how much is used", () => {
  expect(usedWords("neon_hours", 12.53)).toBe("12.5 of 100 hours this month")
  expect(usedWords("neon_database", 31 * 1024 ** 2)).toBe("31 MB of 1 GB")
  expect(usedWords("cloudflare_requests", 1234)).toBe(
    "1,234 of 100,000 requests on the busiest day this week"
  )
  expect(usedWords("cloudflare_time", 3.21)).toBe(
    "3.2 of 10 ms for 99 in 100 requests this week"
  )
})

it("warns at 70% and 85%", () => {
  const status = (used: number | null) => usageStatus("neon_hours", used)
  expect([null, 0, 69.9, 70, 85, 120].map(status)).toEqual([
    "unknown",
    "below",
    "below",
    "near",
    "almost",
    "almost",
  ])
})

it("warns about stopped requests, not about computing time", () => {
  expect(usageStatus("cloudflare_time", 125)).toBe("below")
  expect(usageStatus("cloudflare_stopped", 0)).toBe("below")
  expect(usageStatus("cloudflare_stopped", 1)).toBe("almost")
  expect(usedWords("cloudflare_stopped", 3)).toBe("3 this week")
})
