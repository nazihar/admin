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

export type MarkFilters = { versions: string[]; people: string[] }
export const noMarkFilters: MarkFilters = { versions: [], people: [] }

/** Two people can have the same name, and an admin may have no employee ID. */
export const keyOf = ({ code, name }: UserName) => code ?? name

const fits = (chosen: string[], value: string) =>
  chosen.length === 0 || chosen.includes(value)

/** The newest version first, and in it the order in which they were made. */
export const filterMarks = (
  marks: MemoMark[],
  { versions, people }: MarkFilters
): MemoMark[] =>
  marks
    .filter(
      (mark) =>
        fits(versions, String(mark.version)) && fits(people, keyOf(mark.by))
    )
    .sort((one, other) => other.version - one.version)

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
