import { expect, it } from "vitest"

import type { AttendanceDay } from "../../shared/attendance"
import { describeDay, formatMinutes, statusOf } from "./attendance-words"

const day: AttendanceDay = {
  date: "2026-03-01",
  result: "present",
  firstAt: "09:20",
  lastAt: "17:50",
  lateMinutes: 20,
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
  expect(describeDay({ ...day, firstAt: null, lateMinutes: null })).toBe(
    "No punches"
  )
})

it("shows late only on a day that is otherwise fine", () => {
  expect(statusOf(day)).toBe("late")
  expect(statusOf({ ...day, result: "half" })).toBe("half")
  expect(statusOf({ ...day, lateMinutes: null })).toBe("present")
})

it.each([
  [0, "0 min"],
  [60, "1 h"],
  [61, "1 h 1 min"],
])("writes %i minutes as %s", (minutes, words) => {
  expect(formatMinutes(minutes)).toBe(words)
})
