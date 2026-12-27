import { expect, it } from "vitest"

import { movesFor, taskStatuses } from "./tasks"

const works = { works: true, gives: false, isGiver: false }
const gives = { works: false, gives: true, isGiver: true }
const both = { works: true, gives: true, isGiver: true }
/** Owns the project, and does a task that someone else gave. */
const owner = { works: true, gives: true, isGiver: false }

it("gives nothing to someone who only reads", () => {
  for (const status of taskStatuses) {
    const nobody = { works: false, gives: false, isGiver: false }
    expect(movesFor({ status, needsCheck: false }, nobody)).toEqual([])
  }
})

it("sends a task to the giver only when they want to check it", () => {
  const checked = { status: "in_progress", needsCheck: true } as const
  expect(movesFor(checked, works)).toEqual(["todo", "to_check"])
  expect(movesFor(checked, gives)).toEqual(["todo", "done", "cancelled"])
  expect(movesFor(checked, owner)).toEqual(["todo", "to_check", "cancelled"])
  const plain = { ...checked, needsCheck: false }
  expect(movesFor(plain, works)).toEqual(["todo", "done"])
  expect(movesFor(plain, both)).toEqual(["todo", "done", "cancelled"])
})

it("opens a closed task again only for those who may close it", () => {
  const done = { status: "done", needsCheck: true } as const
  expect(movesFor(done, works)).toEqual([])
  expect(movesFor(done, gives)).toEqual(["todo", "in_progress"])
  const cancelled = { status: "cancelled", needsCheck: false } as const
  expect(movesFor(cancelled, works)).toEqual([])
  expect(movesFor(cancelled, gives)).toEqual(["todo"])
})
