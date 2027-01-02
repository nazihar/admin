import { expect, it } from "vitest"

import type { AttendanceDay } from "../../shared/attendance"
import { reportSheets } from "./attendance-file"

const day: AttendanceDay = {
  date: "2026-03-02",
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

it("makes a sheet of totals and a sheet of days, oldest first", () => {
  const [totals, days] = reportSheets([
    {
      employee: { code: "NG-0002", fullName: "Sample Person" },
      department: "IT",
      days: [
        {
          ...day,
          date: "2026-03-03",
          result: "leave",
          firstAt: null,
          lastAt: null,
          minutes: null,
          lateMinutes: null,
          leave: { typeName: "Sick leave", halfDay: null },
        },
        {
          ...day,
          parts: [
            {
              requestId: "a request",
              place: "visit",
              startedAt: "16:00",
              endedAt: "17:00",
            },
          ],
        },
      ],
      totals: { present: 1, absent: 0, leave: 1, missing: 0, late: 1 },
    },
  ])
  const who = ["NG-0002", "Sample Person"]
  expect(totals.rows.slice(1)).toEqual([[...who, 1, 0, 1, 0, 1, 8.5]])
  expect(days.rows.slice(1)).toEqual([
    [
      ...who,
      "2026-03-02",
      "Monday",
      "Late",
      "",
      "09:20",
      "17:50",
      "Field work 4:00 pm to 5:00 pm",
      8.5,
      20,
    ],
    [
      ...who,
      "2026-03-03",
      "Tuesday",
      "On leave",
      "Sick leave",
      "",
      "",
      "",
      "",
      "",
    ],
  ])
  for (const { rows } of [totals, days]) {
    expect(new Set(rows.map((row) => row.length)).size).toBe(1)
  }
})
