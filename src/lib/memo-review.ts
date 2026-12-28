import type { UserName } from "../../shared/users"
import {
  mostPoints,
  type Area,
  type MemoMark,
  type MemoMarkKind,
  type MemoMarkShape,
  type Spot,
} from "../../shared/memos"

export const markNames: Record<MemoMarkKind, string> = {
  highlight: "Highlight",
  comment: "Comment",
  pen: "Drawing",
}

/** What nobody has marked as done yet, and the rest. */
export type MarkList = "open" | "done"
export const listOf = ({ resolved }: MemoMark): MarkList =>
  resolved ? "done" : "open"

export type MarkFilters = { people: string[] }
export const noMarkFilters: MarkFilters = { people: [] }

/** Two people can have the same name, and an admin may have no employee ID. */
export const keyOf = ({ code, name }: UserName) => code ?? name

const fits = (chosen: string[], value: string) =>
  chosen.length === 0 || chosen.includes(value)

/** The newest version first, and in it the order in which they were made. */
export const filterMarks = (
  marks: MemoMark[],
  { people }: MarkFilters
): MemoMark[] =>
  marks
    .filter((mark) => fits(people, keyOf(mark.by)))
    .sort((one, other) => other.version - one.version)

export type MarkChange =
  | { type: "share" | "unshare" }
  | { type: "delete" }
  | { type: "text"; text: string | null }
  | { type: "resolve"; isResolved: boolean }
  | { type: "replies"; text: string }

/** The number that the next shared mark gets. */
export const nextNumber = (marks: MemoMark[]) =>
  Math.max(0, ...marks.map(({ number }) => number ?? 0)) + 1

/** How the marks look after a change, before the server has answered. */
export function withChange(
  marks: MemoMark[],
  id: string,
  change: MarkChange,
  by: UserName,
  now = new Date()
): MemoMark[] {
  if (change.type === "delete") return marks.filter((mark) => mark.id !== id)
  const at = now.toISOString()
  const changesOf = (mark: MemoMark): Partial<MemoMark> => {
    switch (change.type) {
      case "text":
        return { text: change.text }
      case "share":
        return { isShared: true, number: nextNumber(marks) }
      case "unshare":
        return { isShared: false, number: null }
      // What someone answered can't change anymore.
      case "resolve":
        return change.isResolved
          ? { resolved: { by, at }, canChange: false }
          : { resolved: null }
      case "replies": {
        const reply = { id: -now.getTime(), by, at, text: change.text }
        return { replies: [...mark.replies, reply], canChange: false }
      }
    }
  }
  return marks.map((mark) =>
    mark.id === id ? { ...mark, ...changesOf(mark) } : mark
  )
}

/** What others see too, and nobody has marked as done. */
export const countOpen = (marks: MemoMark[] | undefined) =>
  (marks ?? []).filter((mark) => mark.isShared && !mark.resolved).length

/** The one before or after the chosen mark. After the last comes the first. */
export function markBeside(
  marks: MemoMark[],
  chosen: string | null,
  step: 1 | -1
): MemoMark | undefined {
  const place = marks.findIndex(({ id }) => id === chosen)
  if (place < 0) return marks.at(step === 1 ? 0 : -1)
  return marks[(place + step + marks.length) % marks.length]
}

/** The box around a mark, for what belongs beside it. */
export function boundsOf(shape: MemoMarkShape): Area {
  const spots =
    shape.kind === "comment"
      ? [shape.spot]
      : shape.kind === "pen"
        ? shape.lines.flat()
        : shape.areas.flatMap(({ x, y, width, height }) => [
            { x, y },
            { x: x + width, y: y + height },
          ])
  const across = spots.map(({ x }) => x)
  const down = spots.map(({ y }) => y)
  const x = Math.min(...across)
  const y = Math.min(...down)
  return { x, y, width: Math.max(...across) - x, height: Math.max(...down) - y }
}

/** Where the number of a mark stands. */
export function startOf(shape: MemoMarkShape): Spot {
  switch (shape.kind) {
    case "comment":
      return shape.spot
    case "highlight": {
      const { x, y, height } = shape.areas[0]
      return { x, y: y + height / 2 }
    }
    case "pen":
      return shape.lines[0][0]
  }
}

const rounded = (value: number) => Math.round(value * 10_000) / 10_000
export const roundSpot = ({ x, y }: Spot): Spot => ({
  x: rounded(Math.min(Math.max(x, 0), 1)),
  y: rounded(Math.min(Math.max(y, 0), 1)),
})

/** Adds a point to a line, unless it is hardly any further than the last. */
export function extendLine(line: Spot[], next: Spot): Spot[] {
  const last = line.at(-1)
  const spot = roundSpot(next)
  const isClose = last && Math.hypot(spot.x - last.x, spot.y - last.y) < 0.002
  return isClose ? line : [...line, spot]
}

export const canDrawMore = (lines: Spot[][]) =>
  lines.reduce((sum, line) => sum + line.length, 0) < mostPoints

/** How far a point is from a line between two others. */
function distanceTo(point: Spot, from: Spot, to: Spot): number {
  const across = to.x - from.x
  const down = to.y - from.y
  const length = across ** 2 + down ** 2
  const share = length
    ? ((point.x - from.x) * across + (point.y - from.y) * down) / length
    : 0
  const along = Math.min(Math.max(share, 0), 1)
  return Math.hypot(
    point.x - from.x - along * across,
    point.y - from.y - along * down
  )
}

const sizeOf = ({ shape }: MemoMark) => {
  const { width, height } = boundsOf(shape)
  return width * height
}

/**
 * The highlight or drawing at a place on the page. A drawing counts only on or
 * close to its lines, and wins from what is under it. Of two highlights, the
 * smaller one wins, because the other one can be clicked beside it.
 */
export function markAt(
  marks: MemoMark[],
  spot: Spot,
  /** The page's size and how close is close enough, in pixels. */
  { width, height, reach }: { width: number; height: number; reach: number }
): MemoMark | undefined {
  const inPixels = ({ x, y }: Spot) => ({ x: x * width, y: y * height })
  const point = inPixels(spot)
  const isHit = ({ shape }: MemoMark) => {
    if (shape.kind === "comment") return false
    if (shape.kind === "highlight") {
      return shape.areas.some(
        (area) =>
          spot.x >= area.x &&
          spot.x <= area.x + area.width &&
          spot.y >= area.y &&
          spot.y <= area.y + area.height
      )
    }
    return shape.lines.some((line) =>
      line.some(
        (from, index) =>
          distanceTo(
            point,
            inPixels(from),
            inPixels(line[index + 1] ?? from)
          ) <= reach
      )
    )
  }
  const isLine = ({ shape }: MemoMark) => (shape.kind === "pen" ? 0 : 1)
  return marks
    .filter(isHit)
    .sort(
      (one, other) => isLine(one) - isLine(other) || sizeOf(one) - sizeOf(other)
    )
    .at(0)
}
