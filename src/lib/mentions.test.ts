import { expect, test } from "vitest"

import { findNamed, mentionsIn, nameBeingTyped } from "./mentions"

const people = [
  { code: "NZ-1", fullName: "Abdul Karim" },
  { code: "NZ-2", fullName: "Abdul Karim Khan" },
  { code: "NZ-3", fullName: "Sara Islam" },
  { code: "NZ-4", fullName: "Sara Islam" },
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
    "NZ-1",
    "NZ-2",
  ])
  expect(findNamed(people, "khan").map(({ code }) => code)).toEqual(["NZ-2"])
  expect(findNamed(people, "arim")).toEqual([])
})

test("names only who is meant", () => {
  expect(mentionsIn("@Abdul Karim Khan please", people, [])).toEqual(["NZ-2"])
  expect(mentionsIn("@Abdul Karim and @Abdul Karim Khan", people, [])).toEqual([
    "NZ-2",
    "NZ-1",
  ])
  expect(mentionsIn("@Sara Islam", people, ["NZ-4"])).toEqual(["NZ-4"])
  expect(mentionsIn("@Sara Islam", people, [])).toEqual(["NZ-3", "NZ-4"])
  expect(mentionsIn("@sara islam, look", people, ["NZ-3"])).toEqual(["NZ-3"])
  expect(mentionsIn("@Abdul Karimov had it", people, [])).toEqual([])
  // Chosen first, and then taken out of the text again.
  expect(mentionsIn("Thanks", people, ["NZ-3"])).toEqual([])
})
