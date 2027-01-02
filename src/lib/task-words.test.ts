import { expect, test } from "vitest"

import type { TaskSummary } from "../../shared/tasks"
import { allTasks } from "./task-filters"
import { dueOf, findTasks, isOverdue, sortTasks } from "./task-words"

const today = "2026-03-10"

const task = (values: Partial<TaskSummary>): TaskSummary => ({
  id: "1",
  title: "Order new chairs",
  status: "todo",
  priority: "medium",
  dueOn: null,
  assignee: { code: "NG-1", fullName: "Sara Islam" },
  team: null,
  giver: { name: "Abdul Karim", code: "NG-2" },
  needsCheck: false,
  isPrivate: false,
  repeats: null,
  steps: { done: 0, total: 0 },
  closedAt: null,
  news: null,
  project: null,
  isMine: true,
  isGiver: false,
  canTake: false,
  moves: [],
  ...values,
})

test("a task can be found by when it is due", () => {
  const due = (values: Partial<TaskSummary>) => dueOf(task(values), today)
  expect(due({ dueOn: "2026-03-09" })).toBe("Overdue")
  expect(due({ dueOn: today })).toBe("Today")
  expect(due({ dueOn: "2026-03-17" })).toBe("Next 7 days")
  expect(due({ dueOn: "2026-03-18" })).toBe("Later")
  expect(due({})).toBe("No date")
  expect(due({ dueOn: "2026-03-09", status: "done" })).toBeNull()
})

test("what is finished is never overdue", () => {
  expect(isOverdue({ dueOn: "2026-03-09", status: "todo" }, today)).toBe(true)
  expect(isOverdue({ dueOn: "2026-03-09", status: "done" }, today)).toBe(false)
  expect(isOverdue({ dueOn: today, status: "todo" }, today)).toBe(false)
})

test("the nearest date comes first, and what is finished last", () => {
  const ids = sortTasks([
    task({ id: "older", status: "done", closedAt: "2026-03-01T04:00:00Z" }),
    task({ id: "newer", status: "done", closedAt: "2026-03-05T04:00:00Z" }),
    task({ id: "none" }),
    task({ id: "later", dueOn: "2026-05-01" }),
    task({ id: "first", dueOn: "2026-03-01" }),
  ]).map(({ id }) => id)
  expect(ids).toEqual(["first", "later", "none", "newer", "older"])
})

test("tasks are found by title, person, status, due date and priority", () => {
  const tasks = [
    task({}),
    task({
      id: "2",
      title: "Fix the door",
      priority: "urgent",
      status: "done",
    }),
  ]
  const find = (filters: object) =>
    findTasks(tasks, { ...allTasks, ...filters }, today).map(({ id }) => id)
  expect(find({})).toEqual(["1", "2"])
  expect(find({ search: "chairs sara" })).toEqual(["1"])
  expect(find({ statuses: ["done"] })).toEqual(["2"])
  expect(find({ priorities: ["medium"] })).toEqual(["1"])
  expect(find({ dues: ["No date"] })).toEqual(["1"])
  expect(find({ dues: ["Overdue"] })).toEqual([])
  expect(find({ people: ["NG-9"] })).toEqual([])
})
