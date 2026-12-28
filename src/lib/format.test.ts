import { expect, it } from "vitest"

import { formatAgo, formatLeave } from "./format"

it.each([
  ["2026-01-04", "2026-01-04", null, "4 January 2026"],
  ["2026-01-04", "2026-01-04", "morning" as const, "4 January 2026, morning"],
  ["2026-01-04", "2026-01-06", null, "4 to 6 January 2026"],
  ["2026-01-30", "2026-02-02", null, "30 January to 2 February 2026"],
  ["2026-12-30", "2027-01-02", null, "30 December 2026 to 2 January 2027"],
])("writes leave from %s to %s", (startsOn, endsOn, halfDay, words) => {
  expect(formatLeave({ startsOn, endsOn, halfDay })).toBe(words)
})

it.each([
  ["2026-12-28T05:59:40.000Z", "Just now"],
  ["2026-12-28T05:59:00.000Z", "1 minute ago"],
  ["2026-12-28T03:30:00.000Z", "2 hours ago"],
  ["2026-12-27T05:00:00.000Z", "27 December 2026 at 11:00 am"],
])("says how long ago %s was", (moment, words) => {
  expect(formatAgo(moment, new Date("2026-12-28T06:00:00.000Z"))).toBe(words)
})
