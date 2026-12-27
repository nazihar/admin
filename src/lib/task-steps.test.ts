import { expect, it } from "vitest"

import { movesFor, type TaskStatus } from "../../shared/tasks"
import { stepTo } from "./task-steps"

const ask = (
  status: TaskStatus,
  to: TaskStatus,
  who: { isMine?: boolean; isGiver?: boolean }
) => {
  const { isMine = false, isGiver = false } = who
  const moves = movesFor(
    { status, needsCheck: false },
    { works: isMine, gives: isGiver, isGiver }
  )
  return stepTo({ status, moves, isMine, isGiver, canTake: false }, to).ask
}

it("never asks about what people gave themselves, except to cancel it", () => {
  const own = { isMine: true, isGiver: true }
  expect(ask("todo", "done", own)).toBeUndefined()
  expect(ask("done", "in_progress", own)).toBeUndefined()
  expect(ask("todo", "cancelled", own)).toBeDefined()
})

it("wants to know why something is sent back, wherever it goes", () => {
  const giver = { isGiver: true }
  expect(ask("to_check", "in_progress", giver)?.isRequired).toBe(true)
  expect(ask("to_check", "todo", giver)?.isRequired).toBe(true)
})

it("asks before others hear that a task is open again", () => {
  const doer = { isMine: true }
  expect(ask("done", "in_progress", doer)).toEqual(ask("done", "todo", doer))
  expect(ask("done", "in_progress", doer)).toBeDefined()
  expect(ask("todo", "in_progress", doer)).toBeUndefined()
})
