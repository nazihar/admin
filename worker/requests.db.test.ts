import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import {
  activityLog,
  employees,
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
import { listRequests } from "./request-lists"
import * as changes from "./requests"
import { withdrawRequest, type Decision } from "./requests"

const { db, close } = await freshDatabase()
afterAll(close)

const today = "2026-12-25"
const suggestChange = (
  on: typeof db,
  actor: Actor,
  section: string,
  input: unknown,
  replaces?: string
) => changes.suggestChange(on, actor, section, input, today, replaces)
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
    .insert(personalDetails)
    .values({ employeeId: employee.id, religion: "Sample" })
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

const religionOf = async (employeeId: string) => {
  const [row] = await db
    .select()
    .from(personalDetails)
    .where(eq(personalDetails.employeeId, employeeId))
  return row.religion
}

const newReligion = { religion: "New sample" }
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
    const id = await suggestChange(db, worker, "personal", {
      ...newReligion,
      spouseName: null,
    })

    expect(await religionOf(worker.employeeId)).toBe("Sample")
    const [request] = await db
      .select()
      .from(requests)
      .where(eq(requests.id, id))
    expect(request).toMatchObject({
      status: "pending",
      before: { religion: "Sample" },
      after: newReligion,
    })
  })

  it.each([
    ["officialIds", { nid: "1" }, "not_allowed"],
    ["job", { designation: "Boss" }, "not_allowed"],
    ["toString", {}, "not_allowed"],
    ["personalContact", { primaryMobile: "01999999999" }, "not_allowed"],
    ["personal", { employeeId: "x" }, "invalid"],
    ["personal", { dateOfBirth: "x" }, "invalid"],
    ["personal", { religion: "Sample" }, "nothing_changed"],
    ["personal", {}, "nothing_changed"],
  ])("refuses %s %j as %s", async (section, input, code) => {
    expect(await codeOf(suggestChange(db, worker, section, input))).toBe(code)
  })

  it("allows one waiting request for each section", async () => {
    await suggestChange(db, worker, "personal", newReligion)

    expect(
      await codeOf(suggestChange(db, worker, "personal", newReligion))
    ).toBe("already_pending")
    expect(
      await codeOf(
        suggestChange(db, worker, "background", {
          education: [
            { qualification: "Sample", institution: "Example", year: null },
          ],
        })
      )
    ).toBe("accepted")
  })
})

describe("changing a request that waits", () => {
  it("sends the new values instead of the old ones", async () => {
    const first = await suggestChange(db, worker, "personal", newReligion)
    const second = await suggestChange(
      db,
      worker,
      "personal",
      { spouseName: "Sample Spouse" },
      first
    )
    const rows = await db
      .select()
      .from(requests)
      .where(eq(requests.employeeId, worker.employeeId))
      .orderBy(requests.createdAt)
    expect(rows.map(({ id, status, after }) => [id, status, after])).toEqual([
      [first, "withdrawn", newReligion],
      [second, "pending", { spouseName: "Sample Spouse" }],
    ])
  })

  it("finds the waiting one behind many newer requests", async () => {
    const id = await suggestChange(db, worker, "personal", newReligion)
    await db.insert(requests).values(
      Array.from({ length: 50 }, () => ({
        kind: "profile_change" as const,
        employeeId: worker.employeeId,
        section: "personal",
        status: "withdrawn" as const,
        before: {},
        after: {},
        createdAt: new Date(Date.now() + 60_000),
      }))
    )
    const { mine, hasOlder } = await listRequests(db, worker, today)
    expect(mine).toHaveLength(51)
    expect(mine.at(-1)?.id).toBe(id)
    expect(hasOlder).toEqual({ mine: true, decided: false })

    const all = await listRequests(db, worker, today, true)
    expect(all.hasOlder.mine).toBe(false)
    expect(all.mine.length).toBeGreaterThanOrEqual(51)
  })

  it("only for one's own waiting request about the same section", async () => {
    const id = await suggestChange(db, worker, "personal", newReligion)
    const replace = (who: Actor, section: string, values: object) =>
      codeOf(suggestChange(db, who, section, values, id))
    const values = { spouseName: "Sample Spouse" }
    expect(await replace(hr, "personal", values)).toBe("not_found")
    expect(await replace(worker, "background", { education: [] })).toBe(
      "not_found"
    )
    // A refusal keeps the old request.
    expect(await replace(worker, "personal", {})).toBe("nothing_changed")
    const [request] = await db
      .select()
      .from(requests)
      .where(eq(requests.id, id))
    expect(request.status).toBe("pending")

    await withdrawRequest(db, worker, id)
    expect(await replace(worker, "personal", values)).toBe("already_decided")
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
    suggestChange(db, actor, "personal", newReligion)

  it("updates the record when HR approves, and only once", async () => {
    const id = await send(worker)
    await decideProfileChange(db, hr, id, approve)

    expect(await religionOf(worker.employeeId)).toBe("New sample")
    expect(await codeOf(decideProfileChange(db, hr, id, approve))).toBe(
      "already_decided"
    )
  })

  it("creates personal details that did not exist yet", async () => {
    await db
      .delete(personalDetails)
      .where(eq(personalDetails.employeeId, worker.employeeId))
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
    expect(await religionOf(worker.employeeId)).toBe("Sample")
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
    expect(await religionOf(otherHr.employeeId)).toBe("New sample")
  })

  it("stops when the record changed meanwhile, until that is accepted", async () => {
    const id = await send(worker)
    await db
      .update(personalDetails)
      .set({ religion: "Other sample" })
      .where(eq(personalDetails.employeeId, worker.employeeId))

    expect(await codeOf(decideProfileChange(db, hr, id, approve))).toBe(
      "record_changed"
    )
    expect(await religionOf(worker.employeeId)).toBe("Other sample")

    await decideProfileChange(db, hr, id, {
      approve: true,
      evenIfRecordChanged: true,
    })
    expect(await religionOf(worker.employeeId)).toBe("New sample")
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
    const id = await suggestChange(db, worker, "personal", newReligion)

    expect(await codeOf(withdrawRequest(db, hr, id))).toBe("not_found")
    await withdrawRequest(db, worker, id)
    expect(await codeOf(decideProfileChange(db, hr, id, approve))).toBe(
      "already_decided"
    )
    expect(
      await codeOf(suggestChange(db, worker, "personal", newReligion))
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
