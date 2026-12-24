import { describe, expect, it } from "vitest"

import { findPeople, samplePeople, type Filters } from "./sample-people"

const ids = (filters: Partial<Filters>) =>
  findPeople(samplePeople, {
    search: "",
    departments: [],
    statuses: [],
    ...filters,
  }).map((person) => person.id)

describe("findPeople", () => {
  it("returns everyone when nothing is asked for", () => {
    expect(ids({ search: "  " })).toHaveLength(samplePeople.length)
  })

  it("matches words in any order, ignoring capitals", () => {
    expect(ids({ search: "ENGINEER champa" })).toEqual(["NZ-0003"])
  })

  it("matches an employee ID", () => {
    expect(ids({ search: "nz-0005" })).toEqual(["NZ-0005"])
  })

  it("shows any of the chosen values within one filter", () => {
    expect(ids({ departments: ["HR", "Operations"] })).toEqual([
      "NZ-0001",
      "NZ-0005",
    ])
  })

  it("combines the search and both filters", () => {
    expect(
      ids({ search: "engineer", departments: ["IT"], statuses: ["probation"] })
    ).toEqual(["NZ-0003"])
    expect(ids({ departments: ["HR"], statuses: ["left"] })).toEqual([])
  })
})
