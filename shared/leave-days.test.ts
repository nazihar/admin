import { expect, it } from "vitest"

import { addYears, earnedDays, workingDates } from "./leave-days"

const office = { weekend: [5, 6], holidays: new Set(["2027-02-21"]) }

it("leaves out weekends and holidays", () => {
  // 18 February 2027 is a Thursday, and the 21st a holiday on a Sunday.
  expect(workingDates("2027-02-18", "2027-02-23", office)).toEqual([
    "2027-02-18",
    "2027-02-22",
    "2027-02-23",
  ])
  expect(workingDates("2027-02-19", "2027-02-21", office)).toEqual([])
  expect(workingDates("2027-02-23", "2027-02-22", office)).toEqual([])
})

it("crosses the end of a year", () => {
  expect(workingDates("2026-12-31", "2027-01-03", office)).toEqual([
    "2026-12-31",
    "2027-01-03",
  ])
})

it("finds work anniversaries, also for 29 February", () => {
  expect(addYears("2026-01-04", 1)).toBe("2027-01-04")
  expect(addYears("2024-02-29", 1)).toBe("2025-03-01")
  expect(addYears("2024-02-29", 4)).toBe("2028-02-29")
})

it("rounds earned days up to the next half", () => {
  expect(earnedDays(248, 18)).toBe(14)
  expect(earnedDays(243, 18)).toBe(13.5)
  expect(earnedDays(0, 18)).toBe(0)
})
