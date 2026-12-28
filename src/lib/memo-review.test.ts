import { expect, it } from "vitest"

import type { MemoMark } from "../../shared/memos"
import {
  boundsOf,
  countOpen,
  extendLine,
  filterMarks,
  markAt,
  markBeside,
  noMarkFilters,
  startOf,
  withChange,
  type MarkChange,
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

it("filters by person", () => {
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

it("finds the highlight or drawing at a place", () => {
  const highlight = (id: string, width: number) =>
    mark({
      id,
      shape: {
        kind: "highlight",
        areas: [{ x: 0.1, y: 0.1, width, height: 0.1 }],
      },
    })
  const drawing = mark({
    id: "line",
    shape: {
      kind: "pen",
      lines: [
        [
          { x: 0.1, y: 0.1 },
          { x: 0.9, y: 0.9 },
        ],
      ],
    },
  })
  const all = [highlight("large", 0.8), highlight("small", 0.3), drawing]
  const at = (x: number, y: number) =>
    markAt(all, { x, y }, { width: 100, height: 200, reach: 5 })?.id

  expect(at(0.5, 0.15)).toBe("large")
  expect(at(0.3, 0.12)).toBe("small")
  // On its line, but not in the rest of the box around it.
  expect(at(0.5, 0.51)).toBe("line")
  expect(at(0.12, 0.12)).toBe("line")
  expect(at(0.8, 0.3)).toBeUndefined()
  // What stands at one spot has its number for that.
  expect(
    markAt([mark({})], { x: 0.5, y: 0.5 }, { width: 1, height: 1, reach: 1 })
  ).toBeUndefined()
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

it("shows a change to one mark before the server has answered", () => {
  const now = new Date("2026-12-28T06:00:00.000Z")
  const at = now.toISOString()
  const own = [
    mark({ id: "1", canChange: true }),
    mark({ id: "2", canChange: true, isShared: false, number: null }),
  ]
  const changed = (id: string, change: MarkChange) =>
    withChange(own, id, change, ayesha, now).find((one) => one.id === id)

  expect(changed("1", { type: "delete" })).toBeUndefined()
  expect(changed("1", { type: "text", text: null })?.text).toBeNull()
  expect(changed("1", { type: "unshare" })).toMatchObject({
    isShared: false,
    number: null,
  })
  expect(changed("2", { type: "share" })).toMatchObject({
    isShared: true,
    number: 2,
  })
  // Once someone answered it, it can't change anymore.
  expect(changed("1", { type: "resolve", isResolved: true })).toMatchObject({
    resolved: { by: ayesha, at },
    canChange: false,
  })
  expect(changed("1", { type: "replies", text: "The blue one" })).toMatchObject(
    { replies: [{ by: ayesha, at, text: "The blue one" }], canChange: false }
  )
  expect(
    withChange(own, "1", { type: "delete" }, ayesha).map(({ id }) => id)
  ).toEqual(["2"])
})
