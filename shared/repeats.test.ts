import { expect, it } from "vitest"

import { nextDay, type TaskRepeat } from "./repeats"

// 2 January 2026 is a Friday, the usual day off here together with Saturday.
const isDayOff = (date: string) =>
  [5, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay())
const next = (
  repeats: TaskRepeat,
  first: string,
  last: string,
  today: string
) => nextDay(repeats, first, last, today, isDayOff)

it("comes back on the next working day", () => {
  expect(next("day", "2026-01-01", "2026-01-01", "2026-01-01")).toBe(
    "2026-01-04"
  )
  expect(next("day", "2026-01-04", "2026-01-04", "2026-01-04")).toBe(
    "2026-01-05"
  )
})

it("comes back on the same day of the week, also when finished early", () => {
  expect(next("week", "2026-01-05", "2026-01-05", "2026-01-03")).toBe(
    "2026-01-12"
  )
})

it("skips the days that are over when it was finished late", () => {
  expect(next("week", "2026-01-05", "2026-01-05", "2026-01-20")).toBe(
    "2026-01-26"
  )
  // Today itself can still be done.
  expect(next("week", "2026-01-05", "2026-01-05", "2026-01-19")).toBe(
    "2026-01-19"
  )
  expect(next("day", "2026-01-04", "2026-01-04", "2026-01-07")).toBe(
    "2026-01-07"
  )
})

it("keeps to the end of the month", () => {
  expect(next("month", "2026-01-31", "2026-01-31", "2026-01-31")).toBe(
    "2026-02-28"
  )
  expect(next("month", "2026-01-31", "2026-02-28", "2026-02-28")).toBe(
    "2026-03-31"
  )
  expect(next("month", "2025-12-15", "2025-12-15", "2025-12-15")).toBe(
    "2026-01-15"
  )
})

it("comes back each year, also from 29 February", () => {
  expect(next("year", "2028-02-29", "2028-02-29", "2028-03-01")).toBe(
    "2029-02-28"
  )
  expect(next("year", "2028-02-29", "2031-02-28", "2031-03-01")).toBe(
    "2032-02-29"
  )
})
