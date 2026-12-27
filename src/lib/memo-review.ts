import type { UserName } from "../../shared/users"
import {
  mostPoints,
  type MemoMark,
  type MemoMarkKind,
  type MemoMarkShape,
  type Spot,
} from "../../shared/memos"

export const markNames: Record<MemoMarkKind, string> = {
  highlight: "Highlight",
  comment: "Comment",
  pen: "Pen",
}

export const markStates = {
  open: "Open",
  resolved: "Resolved",
  private: "Only me",
}
type MarkState = keyof typeof markStates

export const stateOf = ({ isShared, resolved }: MemoMark): MarkState =>
  !isShared ? "private" : resolved ? "resolved" : "open"

export type MarkFilters = {
  versions: string[]
  states: string[]
  people: string[]
}
export const noMarkFilters: MarkFilters = {
  versions: [],
  states: [],
  people: [],
}

/** Two people can have the same name, and an admin may have no employee ID. */
export const keyOf = ({ code, name }: UserName) => code ?? name

const fits = (chosen: string[], value: string) =>
  chosen.length === 0 || chosen.includes(value)

/** The newest version first, and in it the order in which they were made. */
export const filterMarks = (
  marks: MemoMark[],
  { versions, states, people }: MarkFilters
): MemoMark[] =>
  marks
    .filter(
      (mark) =>
        fits(versions, String(mark.version)) &&
        fits(states, stateOf(mark)) &&
        fits(people, keyOf(mark.by))
    )
    .sort((one, other) => other.version - one.version)

/** What others see and nobody has resolved. */
export const countOpen = (marks: MemoMark[] | undefined) =>
  (marks ?? []).filter((mark) => stateOf(mark) === "open").length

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
