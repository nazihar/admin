import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import {
  addSampleData,
  sampleSignIn,
  noAuth,
  testIdentify,
} from "../db/sample-data"
import {
  activityLog,
  departments,
  employees,
  jobHistory,
  statusHistory,
  userRoles,
  users,
} from "../db/schema"
import { freshDatabase } from "../db/test-database"
import type {
  EmployeeRecord,
  EmployeeSummary,
  Me,
  NewEmployeeOptions,
} from "../shared/employees"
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
const left = 7

const as = (person: number, path: string, init: RequestInit = {}) =>
  app.request(
    `/api${path}`,
    {
      ...init,
      headers: { ...init.headers, "Test-Sign-In": sampleSignIn(person) },
    },
    { APP_ENV: "test" }
  )

async function read<T>(person: number, path: string): Promise<T> {
  const response = await as(person, path)
  expect(response.status).toBe(200)
  return (await response.json()) as T
}

const record = (person: number, code: string) =>
  read<EmployeeRecord>(person, `/employees/${code}`)

const employeeId = async (number: number) => {
  const [row] = await db
    .select()
    .from(employees)
    .where(eq(employees.number, number))
  return row.id
}

describe("signing in", () => {
  it("tells people who they are", async () => {
    expect(await read<Me>(hr, "/me")).toEqual({
      email: "person1@example.com",
      roles: ["hr"],
      isManager: true,
      // Nobody is in IT.
      handlesOffice: true,
      writesMemos: false,
      employee: { code: "NZ-0001", fullName: "Ayesha Sample" },
    })
  })

  it("tells managers apart from people without a team", async () => {
    expect((await read<Me>(5, "/me")).isManager).toBe(true)
    expect((await read<Me>(3, "/me")).isManager).toBe(false)
  })

  it("gives nothing to a stranger or someone who has left", async () => {
    expect((await as(999, "/employees")).status).toBe(401)
    expect((await as(left, "/employees")).status).toBe(401)
  })

  it("stops at once when a login is disabled", async () => {
    const user = eq(users.authUserId, sampleSignIn(4))
    expect((await as(4, "/me")).status).toBe(200)
    await db.update(users).set({ disabledAt: new Date() }).where(user)
    expect((await as(4, "/me")).status).toBe(401)
    await db.update(users).set({ disabledAt: null }).where(user)
  })
})

describe("the list", () => {
  it("shows HR everyone, with their status", async () => {
    const people = await read<EmployeeSummary[]>(hr, "/employees")

    expect(people).toHaveLength(8)
    expect(people.find(({ code }) => code === "NZ-0007")?.status).toBe("left")
  })

  it("shows colleagues work details only", async () => {
    const people = await read<EmployeeSummary[]>(colleague, "/employees")

    expect(people.map(({ code }) => code)).not.toContain("NZ-0007")
    // Their own status is the only one they see.
    expect(
      people.filter((person) => "status" in person).map(({ code }) => code)
    ).toEqual(["NZ-0002"])
    expect(people[2]).toEqual({
      id: expect.any(String) as string,
      code: "NZ-0003",
      fullName: "Champa Testwala",
      companyEmail: "person3@example.com",
      workPhone: null,
      department: "IT",
      designation: "Software Engineer",
      location: "Head office",
    })
  })
})

describe("a record", () => {
  const publicSections = ["id", "relation", "identity", "workContact", "job"]
  const sectionsFor = async (person: number, code: string) =>
    Object.keys(await record(person, code)).sort()

  it("shows each person only the sections in the access table", async () => {
    const all = [
      ...publicSections,
      "employmentDates",
      "personalContact",
      "emergencyContacts",
      "personal",
      "officialIds",
      "background",
      "consents",
      "documents",
      "customFields",
      "equipment",
    ].sort()
    expect(await sectionsFor(hr, "NZ-0003")).toEqual(
      [...all, "hrNotes", "letters", "attendanceSetup", "canDelete"].sort()
    )
    expect(await sectionsFor(teamMember, "NZ-0003")).toEqual(all)
    expect(await sectionsFor(manager, "NZ-0003")).toEqual(
      [
        ...publicSections,
        "employmentDates",
        "emergencyContacts",
        "equipment",
      ].sort()
    )
    for (const person of [colleague, admin]) {
      expect(await sectionsFor(person, "NZ-0003")).toEqual(
        [...publicSections].sort()
      )
    }
  })

  it("hides the employment type and job history from colleagues", async () => {
    const { job } = await record(colleague, "NZ-0003")

    expect(job.current).toMatchObject({ department: "IT" })
    expect(job.current).not.toHaveProperty("employmentType")
    expect(job).not.toHaveProperty("history")
    expect((await record(manager, "NZ-0003")).job.current).toHaveProperty(
      "employmentType",
      "permanent"
    )
  })

  it("shows the leaving reason to HR only", async () => {
    expect(
      (await record(hr, "NZ-0007")).employmentDates?.current?.leavingReason
    ).toBe("Sample reason")
    expect(
      (await record(teamMember, "NZ-0003")).employmentDates?.current
    ).not.toHaveProperty("leavingReason")
  })

  it("hides people who have left from everyone but HR", async () => {
    expect((await as(colleague, "/employees/NZ-0007")).status).toBe(404)
    expect((await as(hr, "/employees/NZ-9999")).status).toBe(404)
  })

  it("logs HR opening private details, but not people opening their own", async () => {
    const id = await employeeId(8)
    const views = () =>
      db.select().from(activityLog).where(eq(activityLog.employeeId, id))

    await record(8, "NZ-0008")
    await record(colleague, "NZ-0008")
    expect(await views()).toHaveLength(0)

    await record(hr, "NZ-0008")
    expect(await views()).toMatchObject([
      {
        action: "employee.viewed",
        details: { sections: ["personalContact", "personal", "background"] },
      },
    ])
  })

  it("tells only HR about a planned change until it starts", async () => {
    const id = await employeeId(3)
    const [now] = await db
      .select()
      .from(jobHistory)
      .where(eq(jobHistory.employeeId, id))
    const [accounts] = await db
      .select()
      .from(departments)
      .where(eq(departments.name, "Accounts"))
    await db.insert(jobHistory).values({
      ...now,
      id: undefined,
      effectiveFrom: "2999-01-01",
      departmentId: accounts.id,
    })
    await db.insert(statusHistory).values({
      employeeId: id,
      effectiveFrom: "2999-01-01",
      status: "left",
    })

    const seenByHr = await record(hr, "NZ-0003")
    expect(seenByHr.job.history).toHaveLength(2)
    expect(seenByHr.employmentDates?.history).toHaveLength(2)
    expect(seenByHr.job.current?.department).toBe("IT")

    for (const person of [teamMember, manager]) {
      const seen = await record(person, "NZ-0003")
      expect(JSON.stringify(seen)).not.toContain("2999")
      expect(seen.employmentDates?.current?.status).toBe("probation")
    }
  })
})

describe("adding an employee", () => {
  const options = () => read<NewEmployeeOptions>(hr, "/employees/new")
  const send = (person: number, body: unknown) =>
    as(person, "/employees", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })

  const form = async (changes: object = {}) => {
    const { departments, designations, locations } = await options()
    return {
      number: 120,
      fullName: "  Imran Trial ",
      companyEmail: "imran@example.com",
      primaryMobile: "01000 000120",
      joiningDate: "2999-02-01",
      departmentId: departments[0].id,
      designationId: designations[0].id,
      employmentType: "contract",
      status: "probation",
      managerId: await employeeId(5),
      locationId: locations[0].id,
      ...changes,
    }
  }

  it("is for HR only", async () => {
    const body = await form()
    for (const person of [colleague, manager, admin]) {
      expect((await send(person, body)).status).toBe(403)
      // An admin needs the lists to change the job of someone in HR.
      const expected = person === admin ? 200 : 403
      expect((await as(person, "/employees/new")).status).toBe(expected)
    }
  })

  it("saves the record, even for a joining date in the future", async () => {
    const response = await send(hr, await form())
    expect(response.status).toBe(201)
    expect(await response.json()).toEqual({ code: "NZ-0120" })

    expect(await record(hr, "NZ-0120")).toMatchObject({
      identity: { fullName: "Imran Trial" },
      personalContact: { primaryMobile: "01000 000120" },
      job: {
        joiningDate: "2999-02-01",
        current: {
          employmentType: "contract",
          manager: { code: "NZ-0005", fullName: "Esha Demo" },
        },
      },
      employmentDates: { current: { status: "probation" } },
    })
    expect((await options()).nextNumber).toBe(121)
  })

  it("refuses a used number or email and says which", async () => {
    const taken = await send(
      hr,
      await form({ number: 2, companyEmail: "new@example.com" })
    )
    expect(taken.status).toBe(409)
    expect(await taken.json()).toEqual({
      error: "number_taken",
      fields: ["number"],
    })

    const sameEmail = await send(
      hr,
      await form({ number: 500, companyEmail: "PERSON2@example.com" })
    )
    expect(await sameEmail.json()).toEqual({
      error: "email_taken",
      fields: ["companyEmail"],
    })
    // Nothing of a refused record is kept.
    expect((await as(hr, "/employees/NZ-0500")).status).toBe(404)
  })

  it("names the fields that are wrong", async () => {
    const nobody = "00000000-0000-4000-8000-000000000000"
    const wrong = await send(hr, await form({ number: 0, fullName: " " }))
    expect(wrong.status).toBe(422)
    expect(await wrong.json()).toEqual({
      error: "invalid",
      fields: ["number", "fullName"],
    })

    const unknown = await send(
      hr,
      await form({
        number: 501,
        managerId: nobody,
        companyEmail: "x@example.com",
      })
    )
    expect(await unknown.json()).toEqual({
      error: "invalid",
      fields: ["managerId"],
    })
  })

  const loginsOf = async (email: string) =>
    db.select().from(users).where(eq(users.email, email))

  it("gives an ordinary login only when asked", async () => {
    expect(await loginsOf("imran@example.com")).toEqual([])

    const companyEmail = "with-login@example.com"
    const added = await send(
      hr,
      await form({ number: 130, companyEmail, giveLogin: true })
    )
    expect(added.status).toBe(201)
    const [login] = await loginsOf(companyEmail)
    expect(login).toMatchObject({
      employeeId: await employeeId(130),
      authUserId: null,
      disabledAt: null,
    })
    expect(
      await db.select().from(userRoles).where(eq(userRoles.userId, login.id))
    ).toEqual([])
    const log = await db
      .select({ action: activityLog.action })
      .from(activityLog)
      .where(eq(activityLog.employeeId, await employeeId(130)))
      .orderBy(activityLog.id)
    expect(log.map(({ action }) => action)).toEqual([
      "employee.added",
      "user.invited",
    ])
  })

  it("doesn't let HR choose roles", async () => {
    const body = await form({ number: 131, giveLogin: true, roles: ["admin"] })
    expect((await send(hr, body)).status).toBe(422)
  })

  it("leaves a login that already exists to an admin", async () => {
    const [owner] = await db
      .insert(users)
      .values({ email: "outside-owner@example.com" })
      .returning()
    await db.insert(userRoles).values({ userId: owner.id, role: "admin" })

    const person = { number: 132, companyEmail: "Outside-Owner@example.com" }
    const refused = await send(hr, await form({ ...person, giveLogin: true }))
    expect(refused.status).toBe(409)
    expect(await refused.json()).toEqual({
      error: "login_exists",
      fields: ["companyEmail"],
    })
    // Nothing of a refused record is kept.
    expect((await as(hr, "/employees/NZ-0132")).status).toBe(404)

    expect((await send(hr, await form(person))).status).toBe(201)
    expect(await loginsOf(owner.email)).toEqual([owner])
  })

  it("refuses a form sent from another website", async () => {
    const response = await as(hr, "/employees", {
      method: "POST",
      headers: {
        "Content-Type": "text/plain",
        Origin: "https://elsewhere.example",
      },
      body: JSON.stringify(await form({ number: 502 })),
    })
    expect(response.status).toBe(403)
  })
})
