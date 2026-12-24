import { expect, it } from "vitest"

import { formatClock } from "./shifts"

it.each([
  ["00:05", "12:05 am"],
  ["09:00", "9:00 am"],
  ["12:30", "12:30 pm"],
  ["18:00", "6:00 pm"],
])("writes %s as %s", (time, words) => {
  expect(formatClock(time)).toBe(words)
})
