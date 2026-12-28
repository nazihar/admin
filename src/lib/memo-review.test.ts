import { expect, it } from "vitest"

import type { MemoMark } from "../../shared/memos"
import {
  boundsOf,
  countOpen,
  extendLine,
  filterMarks,
  markBeside,
  noMarkFilters,
  startOf,
} from "./memo-review"

const ayesha = { name: "Ayesha Sample", code: "NZ-0001" }
const admin = { name: "admin@example.com", code: null }

const mark = (changes: Partial<MemoMark>): MemoMark => ({
  id: "1",
  number: 1,
  version: 1,
  page: 1,
  shape: { kind: "comment", spot: { x: 0.5, y: 0.5 } },
  text: "Which one?",
  by: ayesha,
  at: "2026-12-27T06:00:00.000Z",
  isMine: false,
  isShared: true,
  canChange: false,
  resolved: null,
  replies: [],
  ...changes,
})
const marks = [
  mark({}),
  mark({ id: "2", resolved: { by: admin, at: "2026-12-27T07:00:00.000Z" } }),
  mark({ id: "3", version: 2, by: admin }),
  mark({ id: "4", version: 2, isShared: false, number: null }),
]
const found = (filters: Partial<typeof noMarkFilters>) =>
  filterMarks(marks, { ...noMarkFilters, ...filters }).map(({ id }) => id)

it("shows the newest version first", () => {
  expect(found({})).toEqual(["3", "4", "1", "2"])
})

it("filters by version and person", () => {
  expect(found({ versions: ["1"] })).toEqual(["1", "2"])
  expect(found({ people: ["admin@example.com"] })).toEqual(["3"])
})

it("goes from one mark to the next, and around", () => {
  expect(markBeside(marks, null, 1)?.id).toBe("1")
  expect(markBeside(marks, null, -1)?.id).toBe("4")
  expect(markBeside(marks, "4", 1)?.id).toBe("1")
  expect(markBeside(marks, "1", -1)?.id).toBe("4")
  expect(markBeside([], "1", 1)).toBeUndefined()
})

it("finds the box around a mark", () => {
  const lines = [
    [
      { x: 0.5, y: 0.25 },
      { x: 0.25, y: 0.5 },
    ],
    [{ x: 0.75, y: 0.5 }],
  ]
  expect(boundsOf({ kind: "pen", lines })).toEqual({
    x: 0.25,
    y: 0.25,
    width: 0.5,
    height: 0.25,
  })
})

it("counts only open marks that others see", () => {
  expect(countOpen(marks)).toBe(2)
  expect(countOpen(undefined)).toBe(0)
})

it("puts the number at the start of a mark", () => {
  const area = { x: 0.25, y: 0.5, width: 0.5, height: 0.25 }
  expect(startOf({ kind: "highlight", areas: [area] })).toEqual({
    x: 0.25,
    y: 0.625,
  })
})

it("leaves out points that are too close, and stays on the page", () => {
  const line = extendLine([], { x: 0.5, y: 0.5 })
  expect(extendLine(line, { x: 0.5001, y: 0.5 })).toBe(line)
  expect(extendLine(line, { x: 1.2, y: -0.1 })).toEqual([
    { x: 0.5, y: 0.5 },
    { x: 1, y: 0 },
  ])
})
