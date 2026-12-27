import { expect, it } from "vitest"

import { joinAreas, moveArea, resizeArea } from "./areas"

const area = { x: 0.5, y: 0.5, width: 0.25, height: 0.25 }
const smallest = { width: 0.125, height: 0.125 }

it("moves a box up to the edges", () => {
  expect(moveArea(area, { x: -0.25, y: 0.125 })).toEqual({
    ...area,
    x: 0.25,
    y: 0.625,
  })
  expect(moveArea(area, { x: -5, y: 5 })).toEqual({ ...area, x: 0, y: 0.75 })
})

it("resizes a box from a corner while the opposite one stays", () => {
  expect(
    resizeArea(area, "bottom-right", { x: 0.125, y: 5 }, smallest)
  ).toEqual({ x: 0.5, y: 0.5, width: 0.375, height: 0.5 })
  expect(
    resizeArea(area, "top-left", { x: -0.125, y: 0.0625 }, smallest)
  ).toEqual({ x: 0.375, y: 0.5625, width: 0.375, height: 0.1875 })
})

it("never makes a box too small", () => {
  expect(resizeArea(area, "bottom-right", { x: -1, y: -1 }, smallest)).toEqual({
    x: 0.5,
    y: 0.5,
    ...smallest,
  })
  expect(resizeArea(area, "top-left", { x: 1, y: 1 }, smallest)).toEqual({
    x: 0.625,
    y: 0.625,
    ...smallest,
  })
})

it("joins the pieces of a selection on each line", () => {
  const size = { width: 0.125, height: 0.0625 }
  expect(
    joinAreas([
      { x: 0.25, y: 0.5, ...size },
      { x: 0.125, y: 0.5, ...size },
      { x: 0.125, y: 0.625, ...size },
      // Far away on the same line, such as in another column.
      { x: 0.75, y: 0.625, ...size },
      { x: 0.5, y: 0.5, width: 0, height: 0.0625 },
    ])
  ).toEqual([
    { x: 0.125, y: 0.5, width: 0.25, height: 0.0625 },
    { x: 0.125, y: 0.625, ...size },
    { x: 0.75, y: 0.625, ...size },
  ])
})
