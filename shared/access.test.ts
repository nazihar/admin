import { describe, expect, it } from "vitest"

import {
  levelFor,
  relationTo,
  sections,
  visibleFields,
  type Level,
  type Section,
} from "./access"

// Copied by hand from the plan, so a change to the rules must be made twice.
const plan: [Section, self: Level, manager: Level, hr: Level, other: Level][] =
  [
    ["identity", "view", "view", "edit", "view"],
    ["photo", "edit", "view", "edit", "view"],
    ["workContact", "view", "view", "edit", "view"],
    ["personalContact", "edit", "none", "edit", "none"],
    ["emergencyContacts", "edit", "view", "edit", "none"],
    ["job", "view", "view", "edit", "view"],
    ["employmentDates", "view", "view", "edit", "none"],
    ["personal", "suggest", "none", "edit", "none"],
    ["officialIds", "view", "none", "edit", "none"],
    ["background", "suggest", "none", "edit", "none"],
    ["consent", "view", "none", "edit", "none"],
    ["documents", "suggest", "none", "edit", "none"],
    ["leave", "view", "view", "edit", "none"],
    ["attendance", "view", "view", "edit", "none"],
    ["equipment", "view", "view", "edit", "none"],
    ["hrOnly", "none", "none", "edit", "none"],
  ]

describe("access to each section", () => {
  it("covers every section", () => {
    expect(plan.map(([section]) => section)).toEqual([...sections])
  })

  it.each(plan)("%s", (section, self, manager, hr, other) => {
    expect(levelFor("self", section)).toBe(self)
    expect(levelFor("manager", section)).toBe(manager)
    expect(levelFor("hr", section)).toBe(hr)
    expect(levelFor("other", section)).toBe(other)
  })
})

describe("relationTo", () => {
  const subject = { employeeId: "worker", managerId: "boss", isInHr: false }

  it("recognises the person, their manager, HR and everyone else", () => {
    expect(relationTo({ employeeId: "worker", roles: [] }, subject)).toBe(
      "self"
    )
    expect(relationTo({ employeeId: "boss", roles: [] }, subject)).toBe(
      "manager"
    )
    expect(relationTo({ employeeId: "x", roles: ["hr"] }, subject)).toBe("hr")
    expect(relationTo({ employeeId: "x", roles: [] }, subject)).toBe("other")
  })

  it("lets an admin manage the records of people in HR, never their own", () => {
    const inHr = { ...subject, isInHr: true }
    expect(relationTo({ employeeId: "x", roles: ["admin"] }, inHr)).toBe("hr")
    expect(relationTo({ employeeId: null, roles: ["admin"] }, inHr)).toBe("hr")
    expect(
      relationTo({ employeeId: "worker", roles: ["hr", "admin"] }, inHr)
    ).toBe("self")
    expect(relationTo({ employeeId: "boss", roles: [] }, inHr)).toBe("manager")
    expect(relationTo({ employeeId: "x", roles: [] }, inHr)).toBe("other")
  })

  it("gives an admin no extra access otherwise", () => {
    expect(relationTo({ employeeId: "x", roles: ["admin"] }, subject)).toBe(
      "other"
    )
    expect(relationTo({ employeeId: null, roles: ["admin"] }, subject)).toBe(
      "other"
    )
  })

  it("does not treat a login without a record as the manager of someone without one", () => {
    expect(
      relationTo(
        { employeeId: null, roles: [] },
        { employeeId: "worker", managerId: null, isInHr: false }
      )
    ).toBe("other")
  })

  it("treats HR staff as ordinary employees on their own record", () => {
    expect(relationTo({ employeeId: "worker", roles: ["hr"] }, subject)).toBe(
      "self"
    )
  })
})

describe("visibleFields", () => {
  const job = { department: "IT", employmentType: "Contract" }
  const dates = { status: "left", leavingReason: "Private" }

  it("hides the employment type from everyone else only", () => {
    expect(visibleFields("other", "job", job)).toEqual({ department: "IT" })
    expect(visibleFields("manager", "job", job)).toEqual(job)
  })

  it("shows the leaving reason to HR only", () => {
    expect(visibleFields("self", "employmentDates", dates)).toEqual({
      status: "left",
    })
    expect(visibleFields("manager", "employmentDates", dates)).toEqual({
      status: "left",
    })
    expect(visibleFields("hr", "employmentDates", dates)).toEqual(dates)
  })

  it("returns nothing at all for a closed section", () => {
    expect(visibleFields("manager", "officialIds", { nid: "1" })).toBeNull()
  })
})
