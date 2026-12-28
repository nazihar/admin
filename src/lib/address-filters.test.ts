import { expect, it } from "vitest"

import {
  choices,
  emptyOf,
  hasFilters,
  hasWords,
  isDay,
  readFilters,
  startOf,
  text,
  writeFilters,
} from "./address-filters"

const rules = {
  search: text("search"),
  from: text("from", isDay),
  departments: choices("department"),
  statuses: choices("status", {
    known: ["open", "done", "left"],
    start: ["open"],
  }),
}

const written = (filters: Parameters<typeof writeFilters<typeof rules>>[1]) =>
  new URLSearchParams(
    Object.entries(writeFilters(rules, filters)).flatMap(([name, value]) =>
      value === null ? [] : [[name, value]]
    )
  )

it("keeps filters in the address, and leaves out how a page starts", () => {
  expect(written(startOf(rules)).size).toBe(0)
  expect(`${written(emptyOf(rules))}`).toBe("status=all")
  for (const filters of [
    startOf(rules),
    emptyOf(rules),
    {
      search: "chairs, & 100%",
      from: "2026-03-10",
      departments: ["Sales, North", "100%2C", "HR"],
      statuses: ["done", "open"],
    },
  ]) {
    const address = new URLSearchParams(`${written(filters)}`)
    expect(readFilters(rules, address)).toEqual(filters)
  }
})

it("lets nothing unknown in", () => {
  const address = new URLSearchParams("status=x&from=soon")
  expect(readFilters(rules, address)).toEqual(emptyOf(rules))
})

it("knows whether something is hidden", () => {
  expect(hasFilters(rules, startOf(rules))).toBe(true)
  expect(hasFilters(rules, emptyOf(rules))).toBe(false)
})

it("finds every word anywhere", () => {
  expect(hasWords("", "Laptop")).toBe(true)
  expect(hasWords(" lap  it-0", "Laptop", null, "IT-014")).toBe(true)
  expect(hasWords("lap phone", "Laptop")).toBe(false)
})
