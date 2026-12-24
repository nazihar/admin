import { readSheet } from "read-excel-file/universal-single-thread"
import { describe, expect, it } from "vitest"

import { makeExcel } from "./excel"
import { describeProblem, importColumns, readPeople } from "./import-file"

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
        "nz-0007",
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

it("says which row and column has a problem", () => {
  expect(
    describeProblem({ row: 1, field: "number", code: "taken" }, [2, 4])
  ).toBe("Row 4: Employee ID is already used by someone else.")
})
