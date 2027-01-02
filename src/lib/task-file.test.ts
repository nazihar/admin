import { expect, it } from "vitest"

import type { TaskSummary } from "../../shared/tasks"
import { taskSheet } from "./task-file"

const task: TaskSummary = {
  id: "1",
  title: "Order new chairs",
  status: "done",
  priority: "high",
  dueOn: "2026-03-10",
  assignee: null,
  team: "it",
  giver: { name: "Abdul Karim", code: "NG-2" },
  needsCheck: false,
  isPrivate: false,
  repeats: "month",
  steps: { done: 1, total: 2 },
  // Already the 11th in Dhaka.
  closedAt: "2026-03-10T20:00:00.000Z",
  news: null,
  project: { id: "2", name: "Second floor", canOpen: true },
  isMine: false,
  isGiver: false,
  canTake: false,
  moves: [],
}

it("has a row for each task under the headers", () => {
  const { rows, widths } = taskSheet([task])
  expect(rows[0]).toHaveLength(widths.length)
  expect(rows[1]).toEqual([
    "Order new chairs",
    "Second floor",
    "Anyone in IT",
    "Abdul Karim",
    "2026-03-10",
    "Every month",
    "High",
    "Done",
    "2026-03-11",
    "1 of 2",
  ])
})
