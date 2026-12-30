import { expect, it } from "vitest"

import type { AttendanceDay } from "../../shared/attendance"
import { describeDay, formatMinutes, statusOf } from "./attendance-words"

const day: AttendanceDay = {
  date: "2026-03-01",
  result: "present",
  firstAt: "09:20",
  lastAt: "17:50",
  parts: [],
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

it("names the parts of a day in their order", () => {
  const part = (startedAt: string, endedAt: string) => ({
    requestId: "a request",
    startedAt,
    endedAt,
  })
  const office = {
    ...day,
    firstAt: "09:00",
    lastAt: "13:00",
    lateMinutes: null,
    minutes: 480,
    parts: [{ ...part("16:00", "20:00"), place: "home" as const }],
  }
  expect(describeDay(office)).toBe(
    "Office 9:00 am to 1:00 pm, Home 4:00 pm to 8:00 pm. 8 h in all"
  )
  const meeting = {
    ...office,
    firstAt: "11:05",
    lastAt: null,
    minutes: 120,
    parts: [{ ...part("09:00", "11:00"), place: "visit" as const }],
  }
  expect(describeDay(meeting)).toBe(
    "Field work 9:00 am to 11:00 am, punched at 11:05 am. 2 h in all"
  )
  expect(describeDay({ ...meeting, firstAt: null })).toBe(
    "Field work 9:00 am to 11:00 am. 2 h in all"
  )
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
