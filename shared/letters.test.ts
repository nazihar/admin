import { expect, it } from "vitest"

import { fillIn, openBlanks } from "./letters"

const body = "Dear [Full name],\n[Full name] earns [Monthly salary]. [Last day]"

it("fills in what is known and leaves the rest", () => {
  const letter = fillIn(body, {
    "Full name": "Sample $& Person",
    "Last day": null,
  })
  expect(letter).toBe(
    "Dear Sample $& Person,\nSample $& Person earns [Monthly salary]. [Last day]"
  )
  expect(openBlanks(letter)).toEqual(["[Monthly salary]", "[Last day]"])
})

it("names each open part once", () => {
  expect(openBlanks("[A] [A] [B]")).toEqual(["[A]", "[B]"])
  expect(openBlanks("Nothing open [] here")).toEqual([])
})
