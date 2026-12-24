import { expect, it } from "vitest"

import { formatDate } from "./format"

it("writes a date in words", () => {
  expect(formatDate("2026-01-04")).toBe("4 January 2026")
})
