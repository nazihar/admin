import { describe, expect, it } from "vitest"

import { findPeople, samplePeople } from "./sample-people"

const ids = (search: string, department: string | null = null) =>
  findPeople(samplePeople, search, department).map((person) => person.id)

describe("findPeople", () => {
  it("returns everyone when nothing is asked for", () => {
    expect(ids("  ")).toHaveLength(samplePeople.length)
  })

  it("matches words in any order, ignoring capitals", () => {
    expect(ids("ENGINEER champa")).toEqual(["NZ-0003"])
  })

  it("matches an employee ID", () => {
    expect(ids("nz-0005")).toEqual(["NZ-0005"])
  })

  it("combines the search with a department", () => {
    expect(ids("engineer", "Sales")).toEqual([])
    expect(ids("", "IT")).toEqual(["NZ-0003", "NZ-0006"])
  })
})
