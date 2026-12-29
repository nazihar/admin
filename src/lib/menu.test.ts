import { expect, it } from "vitest"

import { barLinksOf, menuFor, openLinkOf } from "@/lib/menu"
import type { Me } from "../../shared/employees"

const employee = {} as Me["employee"]
const person = { employee, isManager: false, handlesOffice: false }
const names = (me: Parameters<typeof menuFor>[0]) =>
  menuFor(me).map(({ label, links }) => [
    label,
    ...links.map(({ label }) => label),
  ])
const bar = (me: Parameters<typeof menuFor>[0]) =>
  barLinksOf(menuFor(me)).map(({ label }) => label)

it("shows most people only their own places", () => {
  expect(names({ ...person, roles: [] })).toEqual([
    [
      "",
      "Home",
      "My attendance",
      "My leave",
      "My requests",
      "My tasks",
      "Projects",
      "Memos",
      "Employees",
    ],
  ])
})

it("has Approvals in the bar for whoever answers requests", () => {
  expect(bar({ ...person, roles: [] })).toEqual(["Home", "Tasks", "Requests"])
  const approving = ["Home", "Tasks", "Approvals"]
  expect(bar({ ...person, roles: [], isManager: true })).toEqual(approving)
  expect(bar({ ...person, roles: ["hr"] })).toEqual(approving)
  expect(bar({ ...person, roles: ["admin"] })).toEqual(approving)
})

it("finds the link of the open page", () => {
  const manager = menuFor({ ...person, roles: [], isManager: true })
  expect(openLinkOf(manager, "/tasks/team/1")).toBe("/tasks/team")
  expect(openLinkOf(manager, "/tasks/1")).toBe("/tasks")
  expect(openLinkOf(manager, "/notices")).toBe("/")
  expect(openLinkOf(manager, "/notifications")).toBeUndefined()
  const admin = menuFor({ ...person, roles: ["admin"] })
  expect(openLinkOf(admin, "/users")).toBe("/settings")
})
