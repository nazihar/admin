import { expect, it } from "vitest"

import { readFilters, writeFilters } from "./address-filters"
import { allTasks, openTasks, taskRules } from "./task-filters"

it("shows open tasks at first, and all of them after Reset", () => {
  expect(readFilters(taskRules, new URLSearchParams())).toEqual(openTasks)
  expect(writeFilters(taskRules, allTasks).status).toBe("all")
  // Nothing unknown gets in.
  expect(
    readFilters(taskRules, new URLSearchParams("due=x&priority=x"))
  ).toEqual(openTasks)
})
