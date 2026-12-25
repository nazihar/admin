import { readSheet } from "read-excel-file/universal-single-thread"
import { expect, it } from "vitest"

import { makeExcel } from "./excel"
import { balanceRows, describeBalanceProblem, readBalances } from "./leave-file"

const types = [
  { id: "c", name: "Casual leave" },
  { id: "s", name: "Sick leave" },
]

it("reads back the template it makes", async () => {
  const rows = balanceRows({
    types,
    people: [
      {
        number: 7,
        fullName: "Sample Person",
        department: null,
        left: { c: 6.5, s: 0 },
      },
    ],
  })
  const blob = await makeExcel([{ sheet: "Leave", widths: [], rows }])
  expect(readBalances(await readSheet(blob), types)).toEqual({
    people: [{ number: 7, left: { c: 6.5, s: 0 } }],
    rows: [2],
    hasColumns: true,
    ignoredHeaders: [],
  })
})

it("skips empty cells and rows, and names other columns", () => {
  expect(
    readBalances(
      [
        ["employee id", "Notes", "SICK LEAVE"],
        [null, null, null],
        ["nz-0002", "x", "3.5"],
        [3, null, null],
        ["?", null, "many"],
      ],
      types
    )
  ).toEqual({
    people: [
      { number: 2, left: { s: 3.5 } },
      { number: 3, left: {} },
      { number: "?", left: { s: "many" } },
    ],
    rows: [3, 4, 5],
    hasColumns: true,
    ignoredHeaders: ["Notes"],
  })
  expect(readBalances([["Employee ID"]], types).hasColumns).toBe(false)
})

it("names the row in Excel and the leave type", () => {
  const problem = { row: 1, field: "s", code: "invalid" as const }
  expect(describeBalanceProblem(problem, [2, 5], types)).toBe(
    "Row 5: Sick leave must be a number of days from 0 to 366, such as 7 or 7.5."
  )
})
