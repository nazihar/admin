import { expect, test } from "vitest"

import { findNamed, mentionsIn, nameBeingTyped } from "./mentions"

const people = [
  { code: "NG-1", fullName: "Abdul Karim" },
  { code: "NG-2", fullName: "Abdul Karim Khan" },
  { code: "NG-3", fullName: "Sara Islam" },
  { code: "NG-4", fullName: "Sara Islam" },
]

test("finds the name that is being typed", () => {
  expect(nameBeingTyped("Ask @sar", 8)).toEqual({ start: 4, search: "sar" })
  expect(nameBeingTyped("@", 1)).toEqual({ start: 0, search: "" })
  expect(nameBeingTyped("Ask @sar about it", 8)?.search).toBe("sar")
  expect(nameBeingTyped("mail sara@example.com", 21)).toBeNull()
  expect(nameBeingTyped("Nothing here", 12)).toBeNull()
})

test("suggests people by any part of their name", () => {
  expect(findNamed(people, "kar").map(({ code }) => code)).toEqual([
    "NG-1",
    "NG-2",
  ])
  expect(findNamed(people, "khan").map(({ code }) => code)).toEqual(["NG-2"])
  expect(findNamed(people, "arim")).toEqual([])
})

test("names only who is meant", () => {
  expect(mentionsIn("@Abdul Karim Khan please", people, [])).toEqual(["NG-2"])
  expect(mentionsIn("@Abdul Karim and @Abdul Karim Khan", people, [])).toEqual([
    "NG-2",
    "NG-1",
  ])
  expect(mentionsIn("@Sara Islam", people, ["NG-4"])).toEqual(["NG-4"])
  expect(mentionsIn("@Sara Islam", people, [])).toEqual(["NG-3", "NG-4"])
  expect(mentionsIn("@sara islam, look", people, ["NG-3"])).toEqual(["NG-3"])
  expect(mentionsIn("@Abdul Karimov had it", people, [])).toEqual([])
  // Chosen first, and then taken out of the text again.
  expect(mentionsIn("Thanks", people, ["NG-3"])).toEqual([])
})
