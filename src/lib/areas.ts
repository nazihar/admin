import type { Area, Spot } from "../../shared/memos"

// Boxes on a page or a picture, in shares of its width and height.

const within = (value: number, least: number, most: number) =>
  Math.min(Math.max(value, least), Math.max(least, most))

/** Moves a box, but never over an edge. */
export const moveArea = (area: Area, { x, y }: Spot): Area => ({
  ...area,
  x: within(area.x + x, 0, 1 - area.width),
  y: within(area.y + y, 0, 1 - area.height),
})

export const corners = [
  "top-left",
  "top-right",
  "bottom-left",
  "bottom-right",
] as const
export type Corner = (typeof corners)[number]

/** Moves one corner of a box, while the opposite one stays where it is. */
export function resizeArea(
  area: Area,
  corner: Corner,
  by: Spot,
  smallest: { width: number; height: number }
): Area {
  const right = area.x + area.width
  const bottom = area.y + area.height
  const isLeft = corner.endsWith("left")
  const isTop = corner.startsWith("top")
  const x = isLeft ? within(area.x + by.x, 0, right - smallest.width) : area.x
  const y = isTop ? within(area.y + by.y, 0, bottom - smallest.height) : area.y
  return {
    x,
    y,
    width: isLeft
      ? right - x
      : within(area.width + by.x, smallest.width, 1 - x),
    height: isTop
      ? bottom - y
      : within(area.height + by.y, smallest.height, 1 - y),
  }
}

/**
 * The browser gives a rectangle for every piece of a selection. Those next to
 * each other on a line become one.
 */
export function joinAreas(areas: Area[]): Area[] {
  const joined: Area[] = []
  const sorted = areas
    .filter(({ width, height }) => width > 0.001 && height > 0.001)
    .sort((one, other) => one.y - other.y || one.x - other.x)
  for (const area of sorted) {
    const line = joined.find((one) => {
      const top = Math.max(one.y, area.y)
      const bottom = Math.min(one.y + one.height, area.y + area.height)
      const isSameLine = bottom - top > Math.min(one.height, area.height) * 0.6
      const gap =
        Math.max(one.x, area.x) -
        Math.min(one.x + one.width, area.x + area.width)
      return isSameLine && gap < 0.03
    })
    if (!line) {
      joined.push({ ...area })
      continue
    }
    const right = Math.max(line.x + line.width, area.x + area.width)
    const bottom = Math.max(line.y + line.height, area.y + area.height)
    line.x = Math.min(line.x, area.x)
    line.y = Math.min(line.y, area.y)
    line.width = right - line.x
    line.height = bottom - line.y
  }
  return joined
}
