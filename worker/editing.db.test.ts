import { desc, eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import {
  addSampleData,
  sampleSignIn,
  noAuth,
  testIdentify,
} from "../db/sample-data"
import { activityLog, employees, jobHistory, users } from "../db/schema"
import { freshDatabase } from "../db/test-database"
import type { EmployeeRecord } from "../shared/employees"
import { createApp } from "./app"

const { db, close } = await freshDatabase()
afterAll(close)
beforeAll(() => addSampleData(db))

const app = createApp({
  connectAuth: noAuth,
  identify: testIdentify,
  openDatabase: () => Promise.resolve({ db, close: () => Promise.resolve() }),
})

// People in the sample data, by their employee number.
const hr = 1
const colleague = 2
const teamMember = 3
const manager = 5
const admin = 6

async function send(
  person: number,
  method: string,
  path: string,
  body?: unknown
) {
  const response = await app.request(
    `/api/employees/${path}`,
    {
      method,
      headers: {
        "Content-Type": "application/json",
        "Test-Sign-In": sampleSignIn(person),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    { APP_ENV: "test" }
  )
  const text = await response.text()
  return {
    status: response.status,
    body: (text ? JSON.parse(text) : null) as unknown,
  }
}

const record = async (code: string, person = hr) =>
  (await send(person, "GET", code)).body as EmployeeRecord

const row = async (number: number) => {
  const [employee] = await db
    .select()
    .from(employees)
    .where(eq(employees.number, number))
  return employee
}

const lastLog = async (number: number) => {
  const [entry] = await db
    .select()
    .from(activityLog)
    .where(eq(activityLog.employeeId, (await row(number)).id))
    .orderBy(desc(activityLog.id))
    .limit(1)
  return entry
}

const jobOf = async (number: number) => {
  const [job] = await db
    .select()
    .from(jobHistory)
    .where(eq(jobHistory.employeeId, (await row(number)).id))
  const { departmentId, designationId, employmentType, managerId, locationId } =
    job
  return { departmentId, designationId, employmentType, managerId, locationId }
}

describe("who may edit", () => {
  const parts = [
    ["PATCH", "work", { fullName: "Changed" }],
    ["PATCH", "personal", { religion: "Changed" }],
    ["PATCH", "employmentDates", { noticePeriodDays: 1 }],
    ["POST", "status", { effectiveFrom: "2026-03-01", status: "confirmed" }],
    ["DELETE", "job/2999-01-01", undefined],
  ] as const

  it.each(parts)("%s %s is for HR only", async (method, path, body) => {
    for (const person of [teamMember, colleague, manager, admin]) {
      const { status } = await send(person, method, `NZ-0003/${path}`, body)
      expect(status).toBe(403)
    }
  })

  it("stops HR from editing their own record", async () => {
    for (const [method, path, body] of parts) {
      expect((await send(hr, method, `NZ-0001/${path}`, body)).status).toBe(403)
    }
    const job = { ...(await jobOf(1)), effectiveFrom: "2026-03-01" }
    expect((await send(hr, "POST", "NZ-0001/job", job)).status).toBe(403)
  })
})

it("lets people change their own contacts, and nobody else's", async () => {
  const change = { primaryMobile: "01999 999999" }
  for (const person of [colleague, manager, admin]) {
    const path = "NZ-0003/personalContact"
    expect((await send(person, "PATCH", path, change)).status).toBe(403)
  }
  for (const person of [teamMember, hr]) {
    const code = `NZ-000${person}`
    const path = `${code}/personalContact`
    expect((await send(person, "PATCH", path, change)).status).toBe(200)
    expect(await record(code, person)).toMatchObject({
      personalContact: change,
    })
    expect(await lastLog(person)).toMatchObject({
      action: "employee.edited",
      details: { part: "personalContact", fields: ["primaryMobile"] },
    })
  }
})

describe("the record of someone in HR", () => {
  it("is managed by an admin, who can't open other private details", async () => {
    const open = await record("NZ-0001", admin)
    expect(open.relation).toBe("hr")
    expect(open.personalContact?.primaryMobile).toBeTruthy()
    expect((await record("NZ-0002", admin)).personalContact).toBeUndefined()

    const change = { noticePeriodDays: 45 }
    const path = "NZ-0001/employmentDates"
    expect((await send(admin, "PATCH", path, change)).status).toBe(200)
    expect(await lastLog(1)).toMatchObject({ action: "employee.edited" })
    const job = { ...(await jobOf(1)), effectiveFrom: "2026-03-01" }
    expect((await send(admin, "POST", "NZ-0001/job", job)).status).toBe(204)
    expect((await send(admin, "GET", "new")).status).toBe(200)
    expect((await send(teamMember, "GET", "new")).status).toBe(403)
    const { body } = await send(admin, "GET", "NZ-0001/leave")
    expect(body).toMatchObject({ canCorrect: true })
    expect((await send(admin, "GET", "NZ-0002/leave")).status).toBe(403)
  })
})

describe("editing details", () => {
  it("saves the changes and logs the field names, not the values", async () => {
    const { status } = await send(hr, "PATCH", "NZ-0002/personal", {
      bloodGroup: "O+",
      religion: "Private value",
    })
    expect(status).toBe(200)

    expect((await record("NZ-0002")).personal).toMatchObject({
      bloodGroup: "O+",
      religion: "Private value",
      gender: null,
    })
    await send(hr, "PATCH", "NZ-0002/personal", { gender: "Changed" })
    const entry = await lastLog(2)
    expect(entry.details).toEqual({ part: "personal", fields: ["gender"] })
  })

  it("moves an unused invitation with the company email, not a used login", async () => {
    const loginOf = async (number: number) => {
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.employeeId, (await row(number)).id))
      return user
    }
    const correct = (number: number, companyEmail: string) =>
      send(hr, "PATCH", `NZ-000${number}/work`, { companyEmail })
    const used = await loginOf(4)
    await correct(4, "new4@example.com")
    expect((await loginOf(4)).email).toBe(used.email)

    const inviteOnly = async (number: number) =>
      db
        .update(users)
        .set({ authUserId: null })
        .where(eq(users.id, (await loginOf(number)).id))
    await inviteOnly(4)
    await correct(4, "newer4@example.com")
    expect((await loginOf(4)).email).toBe("newer4@example.com")

    // A login that an admin moved was in use, even before its new password.
    const { id: userId, employeeId } = await loginOf(4)
    await db.insert(activityLog).values({
      actorId: userId,
      action: "user.email_changed",
      employeeId,
    })
    await correct(4, "newest4@example.com")
    expect((await loginOf(4)).email).toBe("newer4@example.com")

    // An admin's invitation stays where it was sent.
    const { authUserId, email } = await loginOf(admin)
    await inviteOnly(admin)
    await correct(admin, "new6@example.com")
    expect((await loginOf(admin)).email).toBe(email)
    await db.update(users).set({ authUserId }).where(eq(users.email, email))
  })

  it("creates the employment dates when they are first filled in", async () => {
    await send(hr, "PATCH", "NZ-0002/employmentDates", {
      probationEnd: "2026-07-04",
      noticePeriodDays: 60,
    })
    expect((await record("NZ-0002")).employmentDates).toMatchObject({
      probationEnd: "2026-07-04",
      noticePeriodDays: 60,
      contractEnd: null,
    })
  })

  it("answers with the new code when the number changes", async () => {
    expect(
      await send(hr, "PATCH", "NZ-0008/work", { number: 88, workPhone: null })
    ).toEqual({ status: 200, body: { code: "NZ-0088" } })
    expect(await send(hr, "PATCH", "NZ-0088/work", { number: 2 })).toEqual({
      status: 409,
      body: { error: "number_taken", fields: ["number"] },
    })
    await send(hr, "PATCH", "NZ-0088/work", { number: 8 })
  })

  it("refuses an empty mobile, unknown fields and unknown parts", async () => {
    expect(
      await send(hr, "PATCH", "NZ-0002/personalContact", { primaryMobile: "" })
    ).toEqual({
      status: 422,
      body: { error: "invalid", fields: ["primaryMobile"] },
    })
    expect(
      (await send(hr, "PATCH", "NZ-0002/work", { createdAt: "2020-01-01" }))
        .status
    ).toBe(422)
    expect((await send(hr, "PATCH", "NZ-0002/constructor", {})).status).toBe(
      404
    )
  })

  it("moves the first job and status with the joining date", async () => {
    const { joiningDate } = (await record("NZ-0004")).job
    await send(hr, "PUT", "NZ-0004/attendance-setup", {
      deviceNumber: null,
      deviceUse: { usesDevice: false, effectiveFrom: joiningDate },
    })
    await send(hr, "PATCH", "NZ-0004/work", { joiningDate: "2026-01-02" })
    expect((await record("NZ-0004")).attendanceSetup?.deviceUse).toEqual([
      { usesDevice: false, effectiveFrom: "2026-01-02" },
    ])

    await send(hr, "PATCH", "NZ-0004/work", { joiningDate: "2026-02-01" })
    const { job, employmentDates } = await record("NZ-0004")
    expect(job.history?.at(-1)?.effectiveFrom).toBe("2026-02-01")
    expect(employmentDates?.history.at(-1)?.effectiveFrom).toBe("2026-02-01")

    // They were confirmed on 1 July, so they can't have joined after that.
    expect(
      await send(hr, "PATCH", "NZ-0004/work", { joiningDate: "2026-07-01" })
    ).toEqual({
      status: 409,
      body: { error: "date_conflict", fields: ["joiningDate"] },
    })
    // The refusal left everything as it was.
    expect((await record("NZ-0004")).job.history?.at(-1)?.effectiveFrom).toBe(
      "2026-02-01"
    )
  })
})

describe("emergency contacts", () => {
  const contact = {
    name: "Sample Relative",
    relationship: "Sister",
    phone: "01000 000099",
  }
  const save = (person: number, code: string, contacts: unknown) =>
    send(person, "PUT", `${code}/emergency-contacts`, contacts)

  it("can be changed by the employee and HR, and nobody else", async () => {
    expect((await save(teamMember, "NZ-0003", [contact])).status).toBe(204)
    expect((await save(hr, "NZ-0001", [contact])).status).toBe(204)
    expect(
      (await save(hr, "NZ-0003", [contact, { ...contact, name: "Second" }]))
        .status
    ).toBe(204)
    for (const person of [manager, colleague, admin]) {
      expect((await save(person, "NZ-0003", [])).status).toBe(403)
    }
    expect(
      (await record("NZ-0003", manager)).emergencyContacts?.map((c) => c.name)
    ).toEqual(["Sample Relative", "Second"])
  })

  it("keeps two people at most", async () => {
    const { status } = await save(hr, "NZ-0003", [contact, contact, contact])
    expect(status).toBe(422)
  })
})

describe("dated changes", () => {
  it("keeps the old job and starts the new one on its date", async () => {
    const other = await jobOf(4)
    await send(hr, "POST", "NZ-0002/job", {
      ...(await jobOf(2)),
      departmentId: other.departmentId,
      effectiveFrom: "2026-06-01",
    })
    await send(hr, "POST", "NZ-0002/job", {
      ...(await jobOf(2)),
      effectiveFrom: "2999-01-01",
    })

    const { job } = await record("NZ-0002")
    expect(job.current?.department).toBe("Sales")
    expect(job.history?.map((entry) => entry.department)).toEqual([
      "Accounts",
      "Sales",
      "Accounts",
    ])
  })

  it("corrects an entry that has the same date", async () => {
    await send(hr, "POST", "NZ-0002/job", {
      ...(await jobOf(2)),
      employmentType: "contract",
      effectiveFrom: "2026-06-01",
    })
    const { job } = await record("NZ-0002")
    expect(job.history).toHaveLength(3)
    expect(job.current?.employmentType).toBe("contract")
  })

  it("refuses a date before joining and reporting to oneself", async () => {
    const job = await jobOf(2)
    expect(
      await send(hr, "POST", "NZ-0002/job", {
        ...job,
        effectiveFrom: "2025-01-01",
      })
    ).toEqual({
      status: 409,
      body: { error: "date_conflict", fields: ["effectiveFrom"] },
    })
    expect(
      (
        await send(hr, "POST", "NZ-0002/job", {
          ...job,
          managerId: (await row(2)).id,
          effectiveFrom: "2026-08-01",
        })
      ).body
    ).toEqual({ error: "invalid", fields: ["managerId"] })
  })

  it("stops the login on the leaving date, not before", async () => {
    const leave = (effectiveFrom: string) =>
      send(hr, "POST", "NZ-0008/status", {
        effectiveFrom,
        status: "left",
        leavingReason: "Sample reason",
      })
    await leave("2999-01-01")
    expect((await send(8, "GET", "NZ-0008")).status).toBe(200)
    await leave("2026-08-01")
    expect((await send(8, "GET", "NZ-0008")).status).toBe(401)
  })

  it("accepts a leaving reason only for someone who leaves", async () => {
    const { status } = await send(hr, "POST", "NZ-0002/status", {
      effectiveFrom: "2026-08-01",
      status: "notice",
      leavingReason: "Sample reason",
    })
    expect(status).toBe(422)
  })

  it("cancels a planned change but never history", async () => {
    const cancel = async (date: string) =>
      (await send(hr, "DELETE", `NZ-0002/job/${date}`)).status

    expect(await cancel("2999-01-01")).toBe(204)
    expect(await cancel("2999-01-01")).toBe(404)
    expect(await cancel("2026-06-01")).toBe(403)
    expect(await cancel("tomorrow")).toBe(422)
    expect((await record("NZ-0002")).job.history).toHaveLength(2)
  })
})
