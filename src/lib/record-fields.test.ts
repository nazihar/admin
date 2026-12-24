import { describe, expect, it } from "vitest"

import { changedValues, recordForms } from "./record-fields"

describe("changedValues", () => {
  const { fields } = recordForms.employmentDates
  const before = {
    probationEnd: "2026-07-04",
    confirmationDate: "",
    contractEnd: "",
    noticePeriodDays: "60",
  }

  it("sends nothing when nothing changed", () => {
    expect(changedValues(fields, before, { ...before })).toEqual({})
  })

  it("sends numbers as numbers and an emptied field as null", () => {
    expect(
      changedValues(fields, before, {
        ...before,
        probationEnd: "",
        noticePeriodDays: "30",
      })
    ).toEqual({ probationEnd: null, noticePeriodDays: 30 })
  })

  it("treats 7 and 0007 as the same employee number", () => {
    const work = recordForms.work.fields
    const start = Object.fromEntries(work.map(({ name }) => [name, "x"]))
    const from = { ...start, number: "0007" }
    expect(changedValues(work, from, { ...from, number: "7" })).toEqual({})
    expect(changedValues(work, from, { ...from, number: "12" })).toEqual({
      number: 12,
    })
  })
})
