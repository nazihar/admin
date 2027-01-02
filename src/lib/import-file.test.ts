import { readSheet } from "read-excel-file/universal-single-thread"
import { describe, expect, it } from "vitest"

import { makeExcel } from "./excel"
import {
  columnsWith,
  describeProblem,
  importColumns,
  readCode,
  readPeople,
} from "./import-file"

const required = importColumns
  .filter((column) => column.required)
  .map(({ header }) => header)

describe("reading a file", () => {
  it("understands IDs, dates, choices and mobiles that lost their 0", () => {
    const { people, rows } = readPeople([
      [
        "employee id",
        "Reporting manager ID",
        "Joining date",
        "Date of birth",
        "Employment type",
        "Status",
        "Primary mobile",
      ],
      [
        "ng-0007",
        5,
        new Date("2024-02-01T00:00:00Z"),
        "9/8/1990",
        "part-time",
        "On Probation",
        1000000000,
      ],
      [null, null, null, null, null, null, null],
      ["x", " ", "soon", null, "Other", null, "01000 000000"],
    ])
    expect(people).toEqual([
      {
        number: 7,
        managerNumber: 5,
        joiningDate: "2024-02-01",
        dateOfBirth: "1990-08-09",
        employmentType: "part_time",
        status: "probation",
        primaryMobile: "01000000000",
      },
      {
        number: "x",
        joiningDate: "soon",
        employmentType: "Other",
        primaryMobile: "01000 000000",
      },
    ])
    expect(rows).toEqual([2, 4])
  })

  it("names missing and unknown columns", () => {
    const { missingHeaders, ignoredHeaders } = readPeople([
      [...required.slice(1), "Salary"],
    ])
    expect(missingHeaders).toEqual(["Employee ID"])
    expect(ignoredHeaders).toEqual(["Salary"])
  })

  it("reads back a file that we made", async () => {
    const blob = await makeExcel([
      {
        sheet: "Employees",
        widths: [20, 20],
        rows: [
          ["Full name", "Name in Bangla"],
          ["=1+1", "নমুনা"],
        ],
      },
    ])
    const { people } = readPeople(await readSheet(blob))
    expect(people).toEqual([{ fullName: "=1+1", nameBangla: "নমুনা" }])
  })
})

it("reads HR's own fields under their own names", () => {
  const field = { employeeCanSee: false, active: true }
  const columns = columnsWith([
    { ...field, id: "a", name: "Bus route", kind: "text", choices: [] },
    { ...field, id: "b", name: "Shirt", kind: "choice", choices: ["M", "XL"] },
    { ...field, id: "c", name: "Permit until", kind: "date", choices: [] },
    {
      ...field,
      id: "d",
      name: "Old",
      kind: "text",
      choices: [],
      active: false,
    },
  ])
  const { people, ignoredHeaders } = readPeople(
    [
      ["Full name", "bus route", "Shirt", "Permit until", "Old"],
      ["Sample", 12, "xl", "31/12/2027", "x"],
      ["Other", null, null, null, null],
    ],
    columns
  )
  expect(people).toEqual([
    { fullName: "Sample", custom: { a: "12", b: "XL", c: "2027-12-31" } },
    { fullName: "Other" },
  ])
  expect(ignoredHeaders).toEqual(["Old"])
  const problem = { row: 0, field: "custom.b", code: "invalid" as const }
  expect(describeProblem(problem, [2], columns)).toBe(
    "Row 2: Shirt is missing or not valid. One of: M, XL."
  )
})

it("says which row and column has a problem", () => {
  expect(
    describeProblem({ row: 1, field: "number", code: "taken" }, [2, 4])
  ).toBe("Row 4: Employee ID is already used by someone else.")
})

it.each(["NG-0007", "ng-7", "NG0007", "NZ-0007", "0007", "7"])(
  "reads the employee ID %j",
  (text) => expect(readCode(text)).toBe(7)
)

it.each(["NG-", "XX-0007", "NG-7a", "NG--7"])(
  "leaves %j for the server to refuse",
  (text) => expect(readCode(text)).toBe(text)
)
