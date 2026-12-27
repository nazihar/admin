import type { Area } from "../../shared/memos"

// Finds a signature on a photo of paper. Colors come as in a canvas: four
// numbers for each point, of which the last says how solid it is.

type Picture = {
  data: Uint8ClampedArray
  width: number
  height: number
}

const brightness = (data: Uint8ClampedArray, at: number) =>
  0.299 * data[at] + 0.587 * data[at + 1] + 0.114 * data[at + 2]

/** How bright the paper is around each point, because photos have shadows. */
function paperOf({ data, width, height }: Picture) {
  const side = Math.max(8, Math.round(Math.max(width, height) / 24))
  const columns = Math.ceil(width / side)
  const rows = Math.ceil(height / side)
  const tiles = new Float32Array(columns * rows)
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const values: number[] = []
      const right = Math.min(width, (column + 1) * side)
      const bottom = Math.min(height, (row + 1) * side)
      for (let y = row * side; y < bottom; y += 2) {
        for (let x = column * side; x < right; x += 2) {
          values.push(brightness(data, (y * width + x) * 4))
        }
      }
      values.sort((one, other) => one - other)
      // Most of a tile is paper, also where a line goes through it.
      tiles[row * columns + column] = values[Math.floor(values.length * 0.8)]
    }
  }
  const tile = (column: number, row: number) =>
    tiles[
      Math.min(Math.max(row, 0), rows - 1) * columns +
        Math.min(Math.max(column, 0), columns - 1)
    ]
  return (x: number, y: number) => {
    const column = x / side - 0.5
    const row = y / side - 0.5
    const left = Math.floor(column)
    const top = Math.floor(row)
    const toRight = column - left
    const toBottom = row - top
    return (
      (tile(left, top) * (1 - toRight) + tile(left + 1, top) * toRight) *
        (1 - toBottom) +
      (tile(left, top + 1) * (1 - toRight) +
        tile(left + 1, top + 1) * toRight) *
        toBottom
    )
  }
}

/** Makes the paper see-through, so only the ink stays. */
export function removePaper(picture: Picture): void {
  const { data, width, height } = picture
  const paper = paperOf(picture)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4
      const around = Math.max(paper(x, y), 1)
      // From 0 for paper to 1 for black. Grain in the paper stays below 0.12.
      const darkness = 1 - brightness(data, at) / around
      const solid = Math.min(Math.max((darkness - 0.12) / 0.25, 0), 1)
      data[at + 3] = Math.round(solid * data[at + 3])
      if (solid === 0) continue
      // Takes out the paper that shows through, or the edges would look gray.
      for (let color = 0; color < 3; color++) {
        data[at + color] = around + (data[at + color] - around) / solid
      }
    }
  }
}

const cell = 6

/**
 * The part of the picture with the signature, in shares of its size. Leaves
 * out specks and shadows at the edges. Empty if there is no ink.
 */
export function findInk({ data, width, height }: Picture): Area | null {
  const columns = Math.ceil(width / cell)
  const rows = Math.ceil(height / cell)
  const ink = new Float32Array(columns * rows)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      ink[Math.floor(y / cell) * columns + Math.floor(x / cell)] +=
        data[(y * width + x) * 4 + 3] / 255
    }
  }

  // Lines that touch, or nearly do, belong together.
  const reach = 3
  const isSeen = new Uint8Array(columns * rows)
  const parts: {
    ink: number
    left: number
    top: number
    right: number
    bottom: number
  }[] = []
  for (let start = 0; start < ink.length; start++) {
    if (isSeen[start] || ink[start] < 1) continue
    const part = { ink: 0, left: columns, top: rows, right: 0, bottom: 0 }
    const waiting = [start]
    isSeen[start] = 1
    while (waiting.length > 0) {
      const at = waiting.pop()!
      const column = at % columns
      const row = Math.floor(at / columns)
      part.ink += ink[at]
      part.left = Math.min(part.left, column)
      part.right = Math.max(part.right, column)
      part.top = Math.min(part.top, row)
      part.bottom = Math.max(part.bottom, row)
      for (
        let y = Math.max(0, row - reach);
        y <= Math.min(rows - 1, row + reach);
        y++
      ) {
        for (
          let x = Math.max(0, column - reach);
          x <= Math.min(columns - 1, column + reach);
          x++
        ) {
          const next = y * columns + x
          if (isSeen[next] || ink[next] < 1) continue
          isSeen[next] = 1
          waiting.push(next)
        }
      }
    }
    parts.push(part)
  }
  const most = Math.max(0, ...parts.map((part) => part.ink))
  const kept = parts.filter((part) => part.ink >= most * 0.04)
  if (kept.length === 0) return null

  const margin = 1
  const left = Math.min(...kept.map((part) => part.left)) - margin
  const top = Math.min(...kept.map((part) => part.top)) - margin
  const right = Math.max(...kept.map((part) => part.right)) + 1 + margin
  const bottom = Math.max(...kept.map((part) => part.bottom)) + 1 + margin
  const x = Math.max(0, (left * cell) / width)
  const y = Math.max(0, (top * cell) / height)
  return {
    x,
    y,
    width: Math.min(1, (right * cell) / width) - x,
    height: Math.min(1, (bottom * cell) / height) - y,
  }
}
