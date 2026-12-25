import { desc, eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it } from "vitest"

import {
  addSampleData,
  sampleSignIn,
  noAuth,
  testIdentify,
} from "../db/sample-data"
import {
  activityLog,
  employees,
  jobHistory,
  statusHistory,
  userRoles,
  users,
} from "../db/schema"
import { freshDatabase } from "../db/test-database"
import type { UserEntry } from "../shared/users"
import { createApp } from "./app"

const { db, close } = await freshDatabase()
afterAll(close)

const app = createApp({
  connectAuth: noAuth,
  identify: testIdentify,
  openDatabase: () => Promise.resolve({ db, close: () => Promise.resolve() }),
})

const hr = 1
const colleague = 2
const admin = 6

async function send(
  person: number,
  method: string,
  path: string,
  body?: unknown
) {
  const response = await app.request(
    `/api${path}`,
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

const list = async () =>
  (await send(admin, "GET", "/users")).body as UserEntry[]
const entry = async (code: string) =>
  (await list()).find((user) => user.code === code)!
const change = async (code: string, body: unknown, person = admin) =>
  (await send(person, "PATCH", `/users/${(await entry(code)).id}`, body)).status
const lastLog = async () => {
  const [row] = await db
    .select()
    .from(activityLog)
    .orderBy(desc(activityLog.id))
    .limit(1)
  return row
}

beforeAll(async () => {
  await addSampleData(db)
  // Someone new, without a login.
  const [job] = await db.select().from(jobHistory).limit(1)
  const [added] = await db
    .insert(employees)
    .values({
      number: 9,
      fullName: "Ishika Newcomer",
      companyEmail: "person9@example.com",
      joiningDate: "2026-06-01",
    })
    .returning()
  await db.insert(jobHistory).values({
    ...job,
    id: undefined,
    employeeId: added.id,
    managerId: null,
    effectiveFrom: "2026-06-01",
  })
  await db.insert(statusHistory).values({
    employeeId: added.id,
    effectiveFrom: "2026-06-01",
    status: "probation",
  })
})

it("is for admins only", async () => {
  const { id } = await entry("NZ-0009")
  for (const person of [hr, colleague]) {
    expect((await send(person, "GET", "/users")).status).toBe(403)
    expect((await send(person, "POST", `/users/${id}`)).status).toBe(403)
    expect(await change("NZ-0002", { roles: ["hr"] }, person)).toBe(403)
    const email = { email: "other@example.com" }
    expect(
      (await send(person, "PUT", `/users/${id}/email`, email)).status
    ).toBe(403)
  }
})

it("lists logins, without people who have left", async () => {
  await db.insert(users).values({ email: "outside-admin@example.com" })
  const everyone = await list()
  expect(everyone.map(({ code }) => code)).not.toContain("NZ-0007")
  expect(await entry("NZ-0001")).toMatchObject({
    login: "active",
    roles: ["hr"],
    isMe: false,
  })
  expect(await entry("NZ-0006")).toMatchObject({ isMe: true })
  expect(await entry("NZ-0009")).toMatchObject({ login: "none", roles: [] })
  expect(everyone.at(-1)).toMatchObject({
    code: null,
    name: "outside-admin@example.com",
    login: "invited",
  })
})

it("gives a login once", async () => {
  const { id } = await entry("NZ-0009")
  expect((await send(admin, "POST", `/users/${id}`)).status).toBe(204)
  expect(await entry("NZ-0009")).toMatchObject({
    login: "invited",
    email: "person9@example.com",
  })
  expect((await send(admin, "POST", `/users/${id}`)).status).toBe(409)
})

it("cuts access at once, and can give it back", async () => {
  expect(await change("NZ-0002", { disabled: true })).toBe(204)
  expect((await send(colleague, "GET", "/me")).status).toBe(401)
  expect((await lastLog()).action).toBe("user.disabled")

  expect(await change("NZ-0002", { disabled: false })).toBe(204)
  expect((await send(colleague, "GET", "/me")).status).toBe(200)
})

it("changes roles and writes down both sets", async () => {
  expect(await change("NZ-0002", { roles: ["hr", "hr"] })).toBe(204)
  expect((await entry("NZ-0002")).roles).toEqual(["hr"])
  expect(await lastLog()).toMatchObject({
    action: "user.roles_changed",
    details: { from: [], to: ["hr"] },
  })

  expect(await change("NZ-0002", { roles: ["owner"] })).toBe(422)
  expect(await change("NZ-0002", { roles: [] })).toBe(204)
  expect((await entry("NZ-0002")).roles).toEqual([])
})

it("refuses changes to one's own login", async () => {
  expect(await change("NZ-0006", { roles: ["admin", "hr"] })).toBe(403)
  expect(await change("NZ-0006", { disabled: true })).toBe(403)
  const { id } = await entry("NZ-0006")
  const email = { email: "other@example.com" }
  expect((await send(admin, "PUT", `/users/${id}/email`, email)).status).toBe(
    403
  )

  const [me] = await db
    .select()
    .from(users)
    .where(eq(users.authUserId, sampleSignIn(admin)))
  const mine = await db
    .select()
    .from(userRoles)
    .where(eq(userRoles.userId, me.id))
  expect(mine.map(({ role }) => role)).toEqual(["admin"])
})

it("an admin who becomes an employee keeps their login and roles", async () => {
  const email = "Owner@example.com"
  const [owner] = await db.insert(users).values({ email }).returning()
  await db.insert(userRoles).values({ userId: owner.id, role: "admin" })
  const [job] = await db.select().from(jobHistory).limit(1)
  const [added] = await db
    .insert(employees)
    .values({
      number: 10,
      fullName: "Omar Owner",
      companyEmail: email.toLowerCase(),
      joiningDate: "2026-06-01",
    })
    .returning()
  await db.insert(jobHistory).values({
    ...job,
    id: undefined,
    employeeId: added.id,
    managerId: null,
    effectiveFrom: "2026-06-01",
  })
  await db.insert(statusHistory).values({
    employeeId: added.id,
    effectiveFrom: "2026-06-01",
    status: "confirmed",
  })

  expect((await send(admin, "POST", `/users/${added.id}`)).status).toBe(204)
  expect(await entry("NZ-0010")).toMatchObject({ email, roles: ["admin"] })
  expect((await list()).filter((user) => user.email === email)).toHaveLength(1)
})
