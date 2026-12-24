import { expect, it } from "vitest"

import { officeToday } from "./today"

it("changes the date at midnight in Dhaka", () => {
  expect(officeToday(new Date("2026-12-31T17:59:59Z"))).toBe("2026-12-31")
  expect(officeToday(new Date("2026-12-31T18:00:00Z"))).toBe("2027-01-01")
})
