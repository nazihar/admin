import { expect, it } from "vitest"

import { formatDate, formatDay } from "./format"

it("writes a date in words", () => {
  expect(formatDate("2026-01-04")).toBe("4 January 2026")
})

it("uses the office's day for a moment", () => {
  expect(formatDay("2026-01-04T20:00:00.000Z")).toBe("5 January 2026")
})
