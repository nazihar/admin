import { expect, it } from "vitest"

import {
  movesFor,
  type TaskDetails,
  type TaskStatus,
  type TaskSummary,
} from "../../shared/tasks"
import { putBack } from "./at-once"
import {
  changeLists,
  moved,
  movedBack,
  movedDetails,
  movesAtOnce,
  stepBack,
  stillWaits,
  withStep,
} from "./task-at-once"

const today = "2026-12-28"
const me = { name: "Ayesha Sample", code: "NZ-0001" }

function task(changes: Partial<TaskSummary> = {}): TaskSummary {
  const { status = "todo", needsCheck = false } = changes
  const { isMine = true, isGiver = true } = changes
  return {
    id: "1",
    title: "Read the rules",
    status,
    priority: "medium",
    dueOn: null,
    assignee: null,
    team: null,
    giver: me,
    needsCheck,
    isPrivate: false,
    repeats: null,
    steps: { done: 0, total: 0 },
    closedAt: null,
    news: null,
    project: null,
    isMine,
    isGiver,
    canTake: false,
    moves: movesFor(
      { status, needsCheck },
      { works: isMine, gives: isGiver, isGiver }
    ),
    ...changes,
  }
}

const steps = [
  { id: 1, title: "Ask", isDone: false },
  { id: 2, title: "Order", isDone: true },
]
const details: TaskDetails = {
  ...task(),
  details: null,
  createdAt: "2026-12-27T06:00:00.000Z",
  steps,
  followers: [],
  events: [],
  canEdit: true,
  canChangeSteps: true,
  canAssign: "anyone",
  canHandBack: false,
  canComment: true,
  canUnfollow: false,
}

it("moves at once only what needs no question", () => {
  expect(movesAtOnce(task(), "done")).toBe(true)
  expect(movesAtOnce(task(), "cancelled")).toBe(false)
  const given = task({ isGiver: false })
  expect(movesAtOnce(given, "in_progress")).toBe(true)
  expect(movesAtOnce(given, "done")).toBe(false)
  // Whoever starts on it for the team also takes it.
  const teams = { isMine: false, isGiver: false, canTake: true }
  const moves: TaskStatus[] = ["in_progress", "done"]
  expect(movesAtOnce(task({ ...teams, moves }), "in_progress")).toBe(false)
})

it("offers the same steps as the server after a move", () => {
  const done = moved(task(), "done")
  expect(done).toMatchObject({
    status: "done",
    moves: ["todo", "in_progress"],
  })
  expect(done.closedAt).not.toBeNull()
  expect(moved(done, "todo")).toEqual(task())
  const given = task({ isGiver: false, needsCheck: true })
  expect(moved(given, "in_progress").moves).toEqual(["todo", "to_check"])
})

it("takes back a move without the rest of the task", () => {
  const done = movedDetails(details, "done")
  expect(done).toMatchObject({ canEdit: false, canAssign: null })
  const now = { ...done, steps: [] }
  expect(movedBack(now, details)).toEqual({ ...details, steps: [] })
})

it("changes one step, and puts it back", () => {
  const ticked = withStep(
    details,
    { type: "tickStep", step: 1, isDone: true },
    -1
  )
  expect(ticked.steps[0].isDone).toBe(true)
  const added = withStep(ticked, { type: "addStep", title: " Pay " }, -1)
  expect(added.steps.at(-1)).toEqual({ id: -1, title: "Pay", isDone: false })
  expect(stepBack(added, ticked, -1)).toEqual(ticked)
  const removed = withStep(added, { type: "removeStep", step: 1 }, -1)
  expect(removed.steps.map(({ id }) => id)).toEqual([2, -1])
  expect(stepBack(removed, details, 1).steps.map(({ id }) => id)).toEqual([
    1, 2, -1,
  ])
})

it("changes a task in every list and puts it back in its place", () => {
  const other = task({ id: "2" })
  const before = { mine: [task(), other], given: [other], hasOlder: false }
  const without = changeLists(before, (tasks) =>
    tasks.filter(({ id }) => id !== "1")
  )
  expect(without).toEqual({ mine: [other], given: [other], hasOlder: false })
  const back = changeLists(
    without,
    (tasks, old) => putBack(tasks, old, "1"),
    before
  )
  expect(back).toEqual(before)
  expect(changeLists([other], () => [])).toEqual([])
})

it("keeps on the home page what still needs someone", () => {
  expect(stillWaits(task(), today)).toBe(false)
  expect(stillWaits(task({ dueOn: today }), today)).toBe(true)
  expect(stillWaits(task({ dueOn: "2026-12-29" }), today)).toBe(false)
  const theirs = { isMine: false, dueOn: today }
  expect(stillWaits(task(theirs), today)).toBe(false)
  expect(stillWaits(task({ ...theirs, status: "to_check" }), today)).toBe(true)
})
