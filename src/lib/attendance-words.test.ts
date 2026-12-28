import { expect, it } from "vitest"

import type { AttendanceDay } from "../../shared/attendance"
import { describeDay, formatMinutes, statusOf } from "./attendance-words"

const day: AttendanceDay = {
  date: "2026-03-01",
  result: "present",
  firstAt: "09:20",
  lastAt: "17:50",
  lateMinutes: 20,
  isNotIn: false,
  minutes: 510,
  leave: null,
  holiday: null,
  correctedBy: null,
}

it("describes a day in words", () => {
  expect(describeDay(day)).toBe("9:20 am to 5:50 pm, 8 h 30 min. 20 min late")
  expect(
    describeDay({
      ...day,
      result: "leave",
      firstAt: null,
      lateMinutes: null,
      leave: { typeName: "Casual leave", halfDay: "morning" },
    })
  ).toBe("Casual leave, morning")
  const noPunches = { ...day, firstAt: null, lateMinutes: null }
  expect(describeDay({ ...noPunches, result: "absent" })).toBe("No punches")
  expect(describeDay(noPunches)).toBe("Doesn't use the attendance device")
  for (const result of ["home", "visit"] as const) {
    const correctedBy = "a request"
    expect(describeDay({ ...noPunches, result, correctedBy })).toBe("Approved")
  }
})

it("shows late only on a day that is otherwise fine", () => {
  expect(statusOf(day)).toBe("late")
  expect(statusOf({ ...day, result: "half" })).toBe("half")
  expect(statusOf({ ...day, lateMinutes: null })).toBe("present")
  expect(statusOf({ ...day, result: "open" })).toBe("late")
})

it("shows who isn't in yet", () => {
  const today = { ...day, result: "open" as const, lateMinutes: null }
  expect(statusOf(today)).toBe("open")
  expect(statusOf({ ...today, isNotIn: true })).toBe("notIn")
})

it.each([
  [0, "0 min"],
  [60, "1 h"],
  [61, "1 h 1 min"],
])("writes %i minutes as %s", (minutes, words) => {
  expect(formatMinutes(minutes)).toBe(words)
})
