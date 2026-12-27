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
