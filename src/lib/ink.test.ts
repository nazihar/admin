import { expect, it } from "vitest"

import { findInk, removePaper } from "./ink"

const width = 600
const height = 300

/** Grainy paper that is darker on one side, with what is drawn on it. */
function photo(isInk: (x: number, y: number) => boolean) {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4
      const paper = 235 - (x / width) * 110 + ((x * 7 + y * 13) % 9) - 4
      const color = isInk(x, y) ? [30, 40, 110] : [paper, paper, paper - 8]
      data.set([...color, 255], at)
    }
  }
  return { data, width, height }
}
const solidAt = ({ data }: { data: Uint8ClampedArray }, x: number, y: number) =>
  data[(y * width + x) * 4 + 3]

const isLine = (x: number, y: number) =>
  x >= 150 && x < 450 && Math.abs(y - 150 - 40 * Math.sin(x / 30)) < 4

it("keeps the ink and removes paper with shadows", () => {
  const picture = photo(isLine)
  removePaper(picture)
  expect(solidAt(picture, 300, 128)).toBeGreaterThan(200)
  const at = (128 * width + 300) * 4
  expect([...picture.data.slice(at, at + 3)]).toEqual([30, 40, 110])
  for (const x of [5, 100, 300, 500, 595]) {
    expect(solidAt(picture, x, 20)).toBe(0)
    expect(solidAt(picture, x, 280)).toBe(0)
  }
})

it("finds the signature and leaves out specks", () => {
  const picture = photo(
    (x, y) => isLine(x, y) || (Math.abs(x - 580) < 3 && Math.abs(y - 10) < 3)
  )
  removePaper(picture)
  const area = findInk(picture)!
  expect(area.x * width).toBeGreaterThan(130)
  expect(area.x * width).toBeLessThanOrEqual(150)
  expect((area.x + area.width) * width).toBeGreaterThanOrEqual(449)
  expect((area.x + area.width) * width).toBeLessThan(470)
  expect(area.y * height).toBeGreaterThan(90)
  expect((area.y + area.height) * height).toBeLessThan(210)
})

it("keeps the dot of an i", () => {
  const picture = photo(
    (x, y) => isLine(x, y) || (Math.abs(x - 300) < 6 && Math.abs(y - 70) < 6)
  )
  removePaper(picture)
  expect(findInk(picture)!.y * height).toBeLessThan(65)
})

it("finds nothing on empty paper", () => {
  const picture = photo(() => false)
  removePaper(picture)
  expect(findInk(picture)).toBeNull()
})
