import { describe, expect, it } from "vitest"

import { addUp, isLate, judgeDay } from "./attendance"

const times = {
  effectiveFrom: "2026-01-01",
  startsAt: "09:00",
  endsAt: "18:00",
  graceMinutes: 10,
  fullDayHours: 6,
}
const judge = (day: Partial<Parameters<typeof judgeDay>[0]>) =>
  judgeDay({
    date: "2026-03-01",
    firstAt: null,
    lastAt: null,
    parts: [],
    times,
    leave: null,
    holiday: null,
    isWeekend: false,
    isOpen: false,
    timeNow: null,
    workedAt: null,
    usesDevice: true,
    correctedBy: null,
    ...day,
  })
const at = (firstAt: string, lastAt = firstAt) => ({ firstAt, lastAt })
const morning = { typeName: "Casual leave", halfDay: "morning" as const }
const home = { workedAt: "home" as const }
const visit = { workedAt: "visit" as const }
const fullLeave = { typeName: "Casual leave", halfDay: null }

describe("a day", () => {
  it.each([
    ["present", at("09:10", "18:00"), null],
    ["present and late", at("09:11", "18:00"), 11],
    ["half", at("09:00", "14:59"), null],
    ["present after exactly the full hours", at("09:00", "15:00"), null],
    ["absent", {}, null],
    ["missing", at("09:00"), null],
    ["missing after two punches in a row", at("09:00", "09:04"), null],
    ["holiday", { ...at("11:00", "15:00"), holiday: "Eid" }, null],
    ["weekend", { ...at("11:00", "15:00"), isWeekend: true }, null],
    ["open", { ...at("09:30"), isOpen: true }, 30],
    ["leave", { leave: fullLeave }, null],
    ["home", { ...home, isOpen: true }, null],
    ["visit", { ...visit, isOpen: true }, null],
    ["visit without being late", { ...at("14:00"), ...visit }, null],
    ["home without being late", { ...at("11:00"), ...home }, null],
    [
      "present with the morning off",
      { ...at("14:00", "18:00"), leave: morning },
      null,
    ],
    ["present without using the device", { usesDevice: false }, null],
    [
      "present on a day that is still open, without using the device",
      { usesDevice: false, isOpen: true },
      null,
    ],
    [
      "present when someone uses the device but doesn't have to",
      { ...at("11:00"), usesDevice: false },
      null,
    ],
    [
      "leave without using the device",
      { usesDevice: false, leave: fullLeave },
      null,
    ],
    [
      "weekend without using the device",
      { usesDevice: false, isWeekend: true },
      null,
    ],
    ["absent with the morning off", { leave: morning }, null],
  ])("is %s", (words, day, lateMinutes) => {
    const judged = judge(day)
    expect(judged.result).toBe(words.split(" ")[0])
    expect(judged.lateMinutes).toBe(lateMinutes)
  })

  it("has hours only with two punches", () => {
    expect(judge(at("09:05", "17:35"))).toMatchObject({
      minutes: 510,
      lastAt: "17:35",
    })
    expect(judge(at("09:05"))).toMatchObject({ minutes: null, lastAt: null })
  })
})

describe("part of a day outside the office", () => {
  const out = (
    startedAt: string,
    endedAt: string,
    place = "visit" as const
  ) => ({
    requestId: `${startedAt} request`,
    place,
    startedAt,
    endedAt,
  })
  const withParts = (...parts: ReturnType<typeof out>[]) => ({ parts })

  it.each([
    [
      "a meeting before the office",
      { ...at("11:00", "18:00"), ...withParts(out("09:00", "11:00")) },
      ["present", 540, null],
    ],
    [
      "a meeting after the office",
      { ...at("09:00", "16:00"), ...withParts(out("16:00", "18:00")) },
      ["present", 540, null],
    ],
    [
      "home after the office",
      { ...at("09:00", "13:00"), ...withParts(out("16:00", "20:00")) },
      ["present", 480, null],
    ],
    [
      "time in both, which counts once",
      { ...at("10:00", "14:00"), ...withParts(out("09:00", "11:00")) },
      ["half", 300, null],
    ],
    [
      "a meeting during the time in the office",
      { ...at("09:00", "14:00"), ...withParts(out("10:00", "12:00")) },
      ["half", 300, null],
    ],
    [
      "two parts",
      {
        ...at("11:00", "13:00"),
        ...withParts(out("09:00", "10:30"), out("17:00", "19:30")),
      },
      ["present", 360, null],
    ],
    [
      "a short meeting alone",
      withParts(out("09:00", "11:00")),
      ["half", 120, null],
    ],
    [
      "a long part alone",
      withParts(out("09:00", "15:00")),
      ["present", 360, null],
    ],
    [
      "a first part after the late limit",
      { ...at("12:00", "18:00"), ...withParts(out("10:00", "12:00")) },
      ["present", 480, 60],
    ],
    [
      "a late punch before a later part",
      { ...at("09:30", "16:00"), ...withParts(out("16:00", "18:00")) },
      ["present", 510, 30],
    ],
    [
      "only one punch",
      { ...at("11:00"), ...withParts(out("09:00", "11:00")) },
      ["missing", 120, null],
    ],
    [
      "only one punch, but a full day outside",
      { ...at("09:00"), ...withParts(out("10:00", "16:00")) },
      ["present", 360, null],
    ],
    [
      "half a day of leave",
      { leave: morning, ...withParts(out("16:00", "18:00")) },
      ["present", 120, null],
    ],
    [
      "a whole day at home",
      { ...home, ...withParts(out("10:00", "11:00")) },
      ["home", 60, null],
    ],
    [
      "a weekend",
      { isWeekend: true, ...withParts(out("10:00", "11:00")) },
      ["weekend", 60, null],
    ],
  ])("counts %s", (_words, day, expected) => {
    const { result, minutes, lateMinutes } = judge(day)
    expect([result, minutes, lateMinutes]).toEqual(expected)
  })

  it("doesn't call someone late or not in because of it today", () => {
    const today = (timeNow: string, day: Parameters<typeof judge>[0]) => {
      const judged = judge({ isOpen: true, timeNow, ...day })
      return [judged.result, judged.lateMinutes, judged.isNotIn]
    }
    const early = withParts(out("09:00", "11:00"))
    expect(today("09:30", early)).toEqual(["open", null, false])
    expect(today("11:30", { ...at("11:10"), ...early })).toEqual([
      "open",
      null,
      false,
    ])
    // Nobody was anywhere yet.
    const evening = withParts(out("16:00", "18:00"))
    expect(today("09:30", evening)).toEqual(["open", null, true])
  })
})

describe("today", () => {
  const today = (day: Parameters<typeof judge>[0], timeNow = "09:11") =>
    judge({ isOpen: true, timeNow, ...day })

  it("waits for the first punch once it would be late", () => {
    expect(today({}).isNotIn).toBe(true)
    expect(today({}, "09:10").isNotIn).toBe(false)
    expect(today(at("09:30"), "10:00").isNotIn).toBe(false)
    // Punches that come with a file say nothing about today yet.
    expect(judge({ isOpen: true }).isNotIn).toBe(false)
    const afternoon = {
      typeName: "Casual leave",
      halfDay: "afternoon" as const,
    }
    expect(today({ leave: afternoon }).isNotIn).toBe(true)
  })

  it.each([
    ["the morning off", { leave: morning }],
    ["the day off", { leave: fullLeave }],
    ["work from home", home],
    ["field work", visit],
    ["a holiday", { holiday: "Eid" }],
    ["a weekend", { isWeekend: true }],
    ["no need to punch", { usesDevice: false }],
  ])("doesn't wait for someone with %s", (_words, day) => {
    expect(today(day, "17:00").isNotIn).toBe(false)
  })

  it("already shows who came late", () => {
    expect(isLate(today(at("09:11")))).toBe(true)
    expect(isLate(today(at("09:10")))).toBe(false)
    expect(isLate(judge(at("09:30", "11:00")))).toBe(false)
  })
})

it("adds up to the number of working days", () => {
  const days = [
    judge(at("09:00", "18:00")),
    judge(at("09:30", "13:00")),
    judge({}),
    judge(at("09:00")),
    judge({ leave: fullLeave }),
    judge({ ...at("14:00", "18:00"), leave: morning }),
    judge({ leave: morning }),
    judge(home),
    judge(visit),
    judge({ isWeekend: true }),
    judge({ isOpen: true }),
  ]
  expect(addUp(days)).toEqual({
    present: 4,
    absent: 2,
    leave: 2,
    missing: 1,
    late: 1,
  })
})
