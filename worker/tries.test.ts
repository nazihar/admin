import { expect, it } from "vitest"

import { mostTries, Tries } from "./tries"

it("stops after the most tries, until a minute has passed", () => {
  const tries = new Tries()
  const start = 1_000_000
  for (let count = 0; count < mostTries; count++) {
    expect(tries.take(start + count)).toBe(true)
  }
  expect(tries.take(start + 1000)).toBe(false)
  expect(tries.take(start + 59_999)).toBe(false)
  expect(tries.take(start + 60_000)).toBe(true)
})
