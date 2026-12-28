import { describe, expect, it } from "vitest"

import type { EmployeeSummary } from "../../shared/employees"
import type { EmploymentStatus } from "../../shared/employment"
import { findEmployees, type Filters } from "./find-employees"

const person = (
  code: string,
  fullName: string,
  designation: string | null,
  department: string | null,
  status?: EmploymentStatus
): EmployeeSummary => ({
  id: code,
  code,
  fullName,
  designation,
  department,
  status,
  companyEmail: `${code}@example.com`,
  workPhone: null,
  location: null,
})

const people = [
  person("NZ-0001", "Ayesha Sample", "HR Manager", "HR", "confirmed"),
  person("NZ-0002", "Champa Testwala", "Software Engineer", "IT", "probation"),
  person("NZ-0003", "Farid Specimen", "Support Engineer", "IT", "confirmed"),
  person("NZ-0004", "Gita Mockup", null, null),
]

const codes = (filters: Partial<Filters>) =>
  findEmployees(people, {
    search: "",
    departments: [],
    statuses: [],
    ...filters,
  }).map(({ code }) => code)

describe("findEmployees", () => {
  it("returns everyone when nothing is asked for", () => {
    expect(codes({ search: "  " })).toHaveLength(people.length)
  })

  it("matches words in any order, ignoring capitals", () => {
    expect(codes({ search: "ENGINEER champa" })).toEqual(["NZ-0002"])
  })

  it("matches an employee ID", () => {
    expect(codes({ search: "nz-0003" })).toEqual(["NZ-0003"])
  })

  it("matches an email address, a work phone and a designation", () => {
    const [one] = people
    const reachable = { ...one, workPhone: "01700-000000", location: "Dhaka" }
    const isFound = (filters: Partial<Filters>) =>
      findEmployees([reachable], { search: "", departments: [], ...filters })
        .length === 1
    expect(isFound({ search: "nz-0001@example.com" })).toBe(true)
    expect(isFound({ search: "01700" })).toBe(true)
    expect(isFound({ search: "manager" })).toBe(true)
    expect(isFound({ locations: ["Dhaka"] })).toBe(true)
    expect(isFound({ locations: ["Sylhet"] })).toBe(false)
  })

  it("shows any of the chosen values within one filter", () => {
    expect(codes({ departments: ["HR", "IT"] })).toHaveLength(3)
  })

  it("combines the search and both filters", () => {
    expect(
      codes({
        search: "engineer",
        departments: ["IT"],
        statuses: ["probation"],
      })
    ).toEqual(["NZ-0002"])
    expect(codes({ departments: ["HR"], statuses: ["left"] })).toEqual([])
  })
})
