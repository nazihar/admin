import { expect, it } from "vitest"

import { describeDays } from "./template-words"

it("says when a task is due, counted from the main date", () => {
  expect(describeDays(-3, "joining")).toBe("3 days before the joining date")
  expect(describeDays(1, "leaving")).toBe("1 day after the last day")
  expect(describeDays(0, null)).toBe("On the end date")
  expect(describeDays(null, null)).toBe("No date")
})
