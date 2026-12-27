import { expect, test } from "vitest"

import type { TaskSummary } from "../../shared/tasks"
import { findTasks, inGroups, isOverdue, taskGroup } from "./task-words"

const today = "2026-03-10"

const task = (values: Partial<TaskSummary>): TaskSummary => ({
  id: "1",
  title: "Order new chairs",
  status: "todo",
  priority: "normal",
  dueOn: null,
  assignee: { code: "NZ-1", fullName: "Sara Islam" },
  team: null,
  giver: { name: "Abdul Karim", code: "NZ-2" },
  needsCheck: false,
  isPrivate: false,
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

test("a task is grouped by when it is due", () => {
  const groupOf = (values: Partial<TaskSummary>) =>
    taskGroup(task(values), today)
  expect(groupOf({ dueOn: "2026-03-09" })).toBe("Overdue")
  expect(groupOf({ dueOn: today })).toBe("Today")
  expect(groupOf({ dueOn: "2026-03-17" })).toBe("Next 7 days")
  expect(groupOf({ dueOn: "2026-03-18" })).toBe("Later")
  expect(groupOf({})).toBe("No date")
  expect(groupOf({ dueOn: "2026-03-09", status: "done" })).toBe("Finished")
  expect(groupOf({ status: "to_check" })).toBe("Being checked")
  expect(groupOf({ status: "to_check", isGiver: true })).toBe("To check")
})

test("what is finished is never overdue", () => {
  expect(isOverdue({ dueOn: "2026-03-09", status: "todo" }, today)).toBe(true)
  expect(isOverdue({ dueOn: "2026-03-09", status: "done" }, today)).toBe(false)
  expect(isOverdue({ dueOn: today, status: "todo" }, today)).toBe(false)
})

test("the groups follow each other, with their own order kept", () => {
  const ids = inGroups(
    [
      task({ id: "later", dueOn: "2026-05-01" }),
      task({ id: "none" }),
      task({ id: "first", dueOn: "2026-03-01" }),
      task({ id: "second", dueOn: "2026-03-02" }),
    ],
    today
  ).map(({ id }) => id)
  expect(ids).toEqual(["first", "second", "later", "none"])
})

test("tasks are found by title, person, status and priority", () => {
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
    findTasks(tasks, {
      search: "",
      statuses: [],
      priorities: [],
      ...filters,
    }).map(({ id }) => id)
  expect(find({})).toEqual(["1", "2"])
  expect(find({ search: "chairs sara" })).toEqual(["1"])
  expect(find({ statuses: ["done"] })).toEqual(["2"])
  expect(find({ priorities: ["normal"] })).toEqual(["1"])
})
