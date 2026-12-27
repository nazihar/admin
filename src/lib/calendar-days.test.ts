import { expect, it } from "vitest"

import { weeksOf } from "./calendar-days"

it("fills the first and last week with the days around the month", () => {
  const weeks = weeksOf("2026-12")
  expect(weeks).toHaveLength(5)
  expect(weeks[0][0]).toBe("2026-11-29")
  expect(weeks[4][6]).toBe("2027-01-02")
})

it("adds no week without a day of the month", () => {
  // From a Sunday to a Saturday.
  const weeks = weeksOf("2026-02")
  expect(weeks).toHaveLength(4)
  expect(weeks[0][0]).toBe("2026-02-01")
  expect(weeks[3][6]).toBe("2026-02-28")
  expect(weeksOf("2026-08")).toHaveLength(6)
})
