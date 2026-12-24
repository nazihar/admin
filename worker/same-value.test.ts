import { expect, it } from "vitest"

import { isSameValue } from "./same-value"

it.each([
  ["a", "a", true],
  [null, undefined, true],
  [null, "", false],
  [2015, "2015", false],
  [[], null, false],
  [[{ a: 1, b: null }], [{ b: null, a: 1 }], true],
  [[{ a: 1 }, { a: 2 }], [{ a: 2 }, { a: 1 }], true],
  [[{ a: 1 }], [{ a: 1 }, { a: 1 }], false],
  [[{ a: "1,b" }], [{ a: "1", b: null }], false],
])("compares %j and %j as %s", (one, other, same) => {
  expect(isSameValue(one, other)).toBe(same)
})
