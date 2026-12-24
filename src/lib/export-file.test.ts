import { expect, it } from "vitest"

import type { ExportedPerson } from "../../shared/export"
import { exportRows } from "./export-file"

const person: ExportedPerson = {
  work: {
    code: "NZ-0001",
    fullName: "Ayesha Sample",
    nameBangla: null,
    companyEmail: "person1@example.com",
    workPhone: null,
    joiningDate: "2026-01-04",
    department: "HR",
    designation: "HR Manager",
    location: null,
    employmentType: "part_time",
    status: "probation",
    managerCode: null,
    managerName: null,
  },
  emergencyContacts: [
    { name: "Sample", relationship: "Sister", phone: "01000 000000" },
  ],
}

it("uses the words of the screens and leaves gaps empty", () => {
  const [headers, row] = exportRows([person], ["emergencyContacts"])
  const value = (header: string) => row[headers.indexOf(header)]
  expect(value("Employment type")).toBe("Part-time")
  expect(value("Status")).toBe("On probation")
  expect(value("Work phone")).toBe("")
  expect(value("Emergency contact 1 phone")).toBe("01000 000000")
  expect(value("Emergency contact 2 phone")).toBe("")
  expect(headers).not.toContain("Religion")
})

it("never puts religion among the other personal details", () => {
  const [headers] = exportRows([person], ["personal"])
  expect(headers).toContain("Date of birth")
  expect(headers).not.toContain("Religion")
})

it("gives each of HR's own fields a column", () => {
  const withRoute = (value: string | null): ExportedPerson => ({
    ...person,
    customFields: [{ name: "Bus route", value }],
  })
  const [headers, first, second] = exportRows(
    [withRoute(null), withRoute("12")],
    ["customFields"]
  )
  expect([headers.at(-1), first.at(-1), second.at(-1)]).toEqual([
    "Bus route",
    "",
    "12",
  ])
  expect(exportRows([], ["customFields"])).toHaveLength(1)
})
