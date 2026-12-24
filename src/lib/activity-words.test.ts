import { expect, it } from "vitest"

import { describeActivity } from "./activity-words"

it("names what was involved in the words of the screens", () => {
  expect(
    describeActivity({
      action: "employee.edited",
      about: ["fullName", "workPhone"],
    })
  ).toBe("Changed the record: Full name, Work phone")
  expect(describeActivity({ action: "hr_note.added", about: [] })).toBe(
    "Added an HR note"
  )
  expect(describeActivity({ action: "user.roles_changed", about: [] })).toBe(
    "Changed the roles: None"
  )
})
