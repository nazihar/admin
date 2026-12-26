import { expect, it } from "vitest"

import { readPunches } from "./punch-file"

it("reads the number and the time, and counts what it can't read", () => {
  const file = [
    "        1\t2026-01-04 08:59:12\t1\t0\t1\t0",
    "0012 2026-01-04 18:01:00 0 1",
    "A7,2026-01-04,09:10:11,1",
    "",
    "Name\tTime",
    "3\t2026-01-06 09:00:00\t1",
    "3\t2025-02-31 09:00:00\t1",
  ].join("\r\n")
  expect(readPunches(file, "2026-01-05")).toEqual({
    punches: [
      ["1", "2026-01-04 08:59:12"],
      ["0012", "2026-01-04 18:01:00"],
      ["A7", "2026-01-04 09:10:11"],
    ],
    unreadable: 3,
  })
})
