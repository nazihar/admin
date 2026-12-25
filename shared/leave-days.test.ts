import { expect, it } from "vitest"

import {
  addYears,
  answerDueOn,
  managerDueOn,
  earnedDays,
  leaveDaysByYear,
  workingDates,
  yearlyDays,
} from "./leave-days"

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

it.each([
  ["2026-01-31", 10],
  ["2026-02-01", 9.5],
  ["2026-07-01", 5],
  ["2026-10-15", 2.5],
  ["2026-12-28", 1],
  ["2025-12-28", 10],
  ["2027-01-01", 0],
])("gives someone who joins on %s %d of 10 days in 2026", (joined, days) => {
  const type = { daysPerYear: 10, partFirstYear: true }
  expect(yearlyDays(type, joined, 2026)).toBe(days)
})

it("gives the whole year when the type has no part of it", () => {
  const type = { daysPerYear: 14, partFirstYear: false }
  expect(yearlyDays(type, "2026-12-28", 2026)).toBe(14)
})

it("counts the days of a leave in each year", () => {
  const leave = { startsOn: "2026-12-30", endsOn: "2027-01-03", halfDay: null }
  expect(leaveDaysByYear(leave, false, office)).toEqual({ 2026: 2, 2027: 1 })
  expect(leaveDaysByYear(leave, true, office)).toEqual({ 2026: 2, 2027: 3 })

  const morning = {
    startsOn: "2027-01-03",
    endsOn: "2027-01-03",
    halfDay: "morning" as const,
  }
  expect(leaveDaysByYear(morning, false, office)).toEqual({ 2027: 0.5 })
  const friday = { ...morning, startsOn: "2027-01-01", endsOn: "2027-01-01" }
  expect(leaveDaysByYear(friday, false, office)).toEqual({})
})

it("gives the last day to answer", () => {
  expect(answerDueOn("2027-01-01", "2027-02-01")).toBe("2027-01-08")
  expect(answerDueOn("2027-01-01", "2027-01-06")).toBe("2027-01-04")
  expect(answerDueOn("2027-01-01", "2026-12-30")).toBe("2027-01-01")
})

it("leaves HR half of the time to answer", () => {
  expect(managerDueOn("2027-01-01", "2027-01-08")).toBe("2027-01-05")
  expect(managerDueOn("2027-01-01", "2027-01-02")).toBe("2027-01-02")
  expect(managerDueOn("2027-01-01", "2027-01-01")).toBe("2027-01-02")
})
