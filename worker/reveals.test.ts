import { expect, it } from "vitest"

import { busiestHour } from "./reveals"

const start = Date.parse("2026-01-05T04:00:00Z")
const reveal = (minute: number, number: string) => ({
  at: new Date(start + minute * 60_000),
  number,
})

it("counts different numbers within one hour", () => {
  expect(
    busiestHour([reveal(70, "c"), reveal(0, "a"), reveal(20, "b")])
  ).toEqual({ count: 2, at: new Date(start + 70 * 60_000) })
})

it("counts a number once, however often it is shown", () => {
  expect(
    busiestHour([reveal(0, "a"), reveal(5, "a"), reveal(61, "a")]).count
  ).toBe(1)
})

it("counts an hour that crosses the clock hour", () => {
  expect(
    busiestHour([reveal(50, "a"), reveal(65, "b"), reveal(100, "c")]).count
  ).toBe(3)
})

it("is zero without any", () => {
  expect(busiestHour([]).count).toBe(0)
})
