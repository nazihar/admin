import { expect, it } from "vitest"

import { allTasks, openTasks, readFilters, writeFilters } from "./task-filters"
import type { TaskFilters } from "./task-words"

const written = (filters: TaskFilters) =>
  new URLSearchParams(
    Object.entries(writeFilters(filters)).flatMap(([name, value]) =>
      value === null ? [] : [[name, value]]
    )
  )

it("keeps the filters of tasks in the address", () => {
  expect(written(openTasks).size).toBe(0)
  for (const filters of [
    openTasks,
    allTasks,
    {
      search: "chairs, & more",
      statuses: ["done", "todo"],
      dues: ["Overdue", "No date"],
      priorities: ["urgent"],
      people: ["NZ-0001", "NZ-0002"],
    },
  ]) {
    expect(readFilters(new URLSearchParams(`${written(filters)}`))).toEqual(
      filters
    )
  }
  // Nothing unknown gets in.
  expect(readFilters(new URLSearchParams("due=x&priority=x"))).toEqual(
    openTasks
  )
})
