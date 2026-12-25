import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import {
  activityLog,
  employees,
  personalContacts,
  personalDetails,
  requests,
  userRoles,
  users,
} from "../db/schema"
import { freshDatabase } from "../db/test-database"
import type { Role } from "../shared/access"
import type { Actor } from "./actor"
import { getBackground, replaceBackground } from "./background"
import { Refusal } from "./refusal"
import * as changes from "./requests"
import { withdrawRequest, type Decision } from "./requests"

const { db, close } = await freshDatabase()
afterAll(close)

const today = "2026-12-25"
const suggestChange = (
  on: typeof db,
  actor: Actor,
  section: string,
  input: unknown
) => changes.suggestChange(on, actor, section, input, today)
const decideProfileChange = (
  on: typeof db,
  actor: Actor,
  id: string,
  decision: Decision
) => changes.decideProfileChange(on, actor, id, decision, today)

let count = 0
async function addPerson(...roles: Role[]) {
  count += 1
  const email = `person${count}@example.com`
  const [employee] = await db
    .insert(employees)
    .values({
      number: count,
      fullName: `Sample Person ${count}`,
      companyEmail: email,
      joiningDate: "2026-01-01",
    })
    .returning()
  await db
    .insert(personalContacts)
    .values({ employeeId: employee.id, primaryMobile: "01000000000" })
  const [user] = await db
    .insert(users)
    .values({ email, employeeId: employee.id })
    .returning()
  for (const role of roles) {
    await db.insert(userRoles).values({ userId: user.id, role })
  }
  return {
    userId: user.id,
    employeeId: employee.id,
    roles,
  } satisfies Actor
}

const codeOf = (work: Promise<unknown>) =>
  work.then(
    () => "accepted",
    (error: unknown) => {
      if (error instanceof Refusal) return error.code
      throw error
    }
  )

const mobileOf = async (employeeId: string) => {
  const [row] = await db
    .select()
    .from(personalContacts)
    .where(eq(personalContacts.employeeId, employeeId))
  return row.primaryMobile
}

const newMobile = { primaryMobile: "01999999999" }
const approve = { approve: true } as const

let worker: Awaited<ReturnType<typeof addPerson>>
let hr: Awaited<ReturnType<typeof addPerson>>
let admin: Awaited<ReturnType<typeof addPerson>>

beforeEach(async () => {
  worker = await addPerson()
  hr = await addPerson("hr")
  admin = await addPerson("admin")
})

describe("sending a request", () => {
  it("leaves the record alone and keeps only what changed", async () => {
    const id = await suggestChange(db, worker, "personalContact", {
      ...newMobile,
      personalEmail: null,
    })

    expect(await mobileOf(worker.employeeId)).toBe("01000000000")
    const [request] = await db
      .select()
      .from(requests)
      .where(eq(requests.id, id))
    expect(request).toMatchObject({
      status: "pending",
      before: { primaryMobile: "01000000000" },
      after: newMobile,
    })
  })

  it.each([
    ["officialIds", { nid: "1" }, "not_allowed"],
    ["job", { designation: "Boss" }, "not_allowed"],
    ["toString", {}, "not_allowed"],
    ["personalContact", { employeeId: "x" }, "invalid"],
    ["personalContact", { primaryMobile: null }, "invalid"],
    ["personalContact", { primaryMobile: "01000000000" }, "nothing_changed"],
    ["personalContact", {}, "nothing_changed"],
  ])("refuses %s %j as %s", async (section, input, code) => {
    expect(await codeOf(suggestChange(db, worker, section, input))).toBe(code)
  })

  it("allows one waiting request for each section", async () => {
    await suggestChange(db, worker, "personalContact", newMobile)

    expect(
      await codeOf(suggestChange(db, worker, "personalContact", newMobile))
    ).toBe("already_pending")
    expect(
      await codeOf(
        suggestChange(db, worker, "personal", { religion: "Sample" })
      )
    ).toBe("accepted")
  })
})

describe("education and past employers", () => {
  const degree = {
    qualification: "Sample degree",
    institution: "Example University",
    year: 2015,
  }
  const school = { ...degree, qualification: "Sample school", year: null }
  const employer = {
    company: "Example Ltd",
    designation: null,
    startedOn: "2020-01-01",
    endedOn: null,
  }

  it("replaces only the lists that changed", async () => {
    const { employeeId } = worker
    await replaceBackground(db, employeeId, {
      education: [degree],
      employers: [employer],
    })
    const id = await suggestChange(db, worker, "background", {
      education: [school, degree],
      employers: [employer],
    })
    const [request] = await db
      .select()
      .from(requests)
      .where(eq(requests.id, id))
    expect(request.before).toEqual({ education: [degree] })

    await decideProfileChange(db, hr, id, approve)
    expect(await getBackground(db, employeeId)).toEqual({
      education: [degree, school],
      employers: [employer],
    })
  })

  it("refuses the same lists in another order", async () => {
    await replaceBackground(db, worker.employeeId, {
      education: [degree, school],
    })
    expect(
      await codeOf(
        suggestChange(db, worker, "background", {
          education: [school, degree],
          employers: [],
        })
      )
    ).toBe("nothing_changed")
  })

  it("notices that HR changed the list meanwhile", async () => {
    const id = await suggestChange(db, worker, "background", {
      education: [degree],
    })
    await replaceBackground(db, worker.employeeId, { education: [school] })
    expect(await codeOf(decideProfileChange(db, hr, id, approve))).toBe(
      "record_changed"
    )
  })
})

describe("deciding", () => {
  const send = (actor: Actor) =>
    suggestChange(db, actor, "personalContact", newMobile)

  it("updates the record when HR approves, and only once", async () => {
    const id = await send(worker)
    await decideProfileChange(db, hr, id, approve)

    expect(await mobileOf(worker.employeeId)).toBe("01999999999")
    expect(await codeOf(decideProfileChange(db, hr, id, approve))).toBe(
      "already_decided"
    )
  })

  it("creates personal details that did not exist yet", async () => {
    const id = await suggestChange(db, worker, "personal", {
      bloodGroup: "O+",
    })
    await decideProfileChange(db, hr, id, approve)

    const [row] = await db
      .select()
      .from(personalDetails)
      .where(eq(personalDetails.employeeId, worker.employeeId))
    expect(row.bloodGroup).toBe("O+")
  })

  it("needs a reason to refuse, and leaves the record alone", async () => {
    const id = await send(worker)

    expect(
      await codeOf(
        decideProfileChange(db, hr, id, { approve: false, reason: "  " })
      )
    ).toBe("reason_needed")
    await decideProfileChange(db, hr, id, {
      approve: false,
      reason: "Please check the number",
    })
    expect(await mobileOf(worker.employeeId)).toBe("01000000000")
  })

  it("is closed to the person, colleagues and admins", async () => {
    const id = await send(worker)
    const colleague = await addPerson()

    for (const actor of [worker, colleague, admin]) {
      expect(await codeOf(decideProfileChange(db, actor, id, approve))).toBe(
        "not_allowed"
      )
    }
  })

  it("lets another HR person or an admin decide for HR, never themselves", async () => {
    const first = await send(hr)
    expect(await codeOf(decideProfileChange(db, hr, first, approve))).toBe(
      "not_allowed"
    )
    await decideProfileChange(db, admin, first, approve)

    const otherHr = await addPerson("hr")
    const second = await send(otherHr)
    await decideProfileChange(db, hr, second, approve)
    expect(await mobileOf(otherHr.employeeId)).toBe("01999999999")
  })

  it("stops when the record changed meanwhile, until that is accepted", async () => {
    const id = await send(worker)
    await db
      .update(personalContacts)
      .set({ primaryMobile: "01555555555" })
      .where(eq(personalContacts.employeeId, worker.employeeId))

    expect(await codeOf(decideProfileChange(db, hr, id, approve))).toBe(
      "record_changed"
    )
    expect(await mobileOf(worker.employeeId)).toBe("01555555555")

    await decideProfileChange(db, hr, id, {
      approve: true,
      evenIfRecordChanged: true,
    })
    expect(await mobileOf(worker.employeeId)).toBe("01999999999")
  })

  it("accepts only one of two decisions made at the same moment", async () => {
    const id = await send(worker)
    const otherHr = await addPerson("hr")

    const results = await Promise.all([
      codeOf(decideProfileChange(db, hr, id, approve)),
      codeOf(
        decideProfileChange(db, otherHr, id, { approve: false, reason: "No" })
      ),
    ])
    expect(results.sort()).toEqual(["accepted", "already_decided"])
  })
})

describe("withdrawing", () => {
  it("works for the sender only, while it is waiting", async () => {
    const id = await suggestChange(db, worker, "personalContact", newMobile)

    expect(await codeOf(withdrawRequest(db, hr, id))).toBe("not_found")
    await withdrawRequest(db, worker, id)
    expect(await codeOf(decideProfileChange(db, hr, id, approve))).toBe(
      "already_decided"
    )
    expect(
      await codeOf(suggestChange(db, worker, "personalContact", newMobile))
    ).toBe("accepted")
  })
})

describe("the activity log", () => {
  it("names the fields and never their values", async () => {
    const id = await suggestChange(db, worker, "personal", {
      religion: "Sample religion",
    })
    await decideProfileChange(db, hr, id, approve)

    const entries = await db
      .select()
      .from(activityLog)
      .where(eq(activityLog.employeeId, worker.employeeId))
    expect(entries.map((entry) => entry.action)).toEqual([
      "request.sent",
      "request.approved",
    ])
    expect(entries.map((entry) => entry.actorId)).toEqual([
      worker.userId,
      hr.userId,
    ])
    expect(JSON.stringify(entries)).toContain('"religion"')
    expect(JSON.stringify(entries)).not.toContain("Sample religion")
  })
})
