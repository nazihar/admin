import { and, desc, eq, ne } from "drizzle-orm"
import { afterAll, beforeAll, expect, it } from "vitest"

import {
  addSampleData,
  sampleSignIn,
  noAuth,
  testIdentify,
} from "../db/sample-data"
import { activityLog, userRoles, users } from "../db/schema"
import { freshDatabase } from "../db/test-database"
import type { ExportedRequest } from "../shared/request-export"
import type { ProfileChangeDetails, RequestLists } from "../shared/requests"
import { createApp } from "./app"

const { db, close } = await freshDatabase()
afterAll(close)
beforeAll(async () => {
  await addSampleData(db)
  // A second person in HR, so that HR's own requests have someone to go to.
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.authUserId, sampleSignIn(8)))
  await db.insert(userRoles).values({ userId: user.id, role: "hr" })
})

const app = createApp({
  connectAuth: noAuth,
  identify: testIdentify,
  openDatabase: () => Promise.resolve({ db, close: () => Promise.resolve() }),
})

// People in the sample data, by their employee number.
const hr = 1
const colleague = 2
const employee = 3
const manager = 5
const admin = 6
const secondHr = 8

async function send(
  person: number,
  method: string,
  path: string,
  body?: unknown
) {
  const response = await app.request(
    `/api/requests${path}`,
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

const lists = async (person: number) =>
  (await send(person, "GET", "")).body as RequestLists
const details = async (person: number, id: string) =>
  (await send(person, "GET", `/${id}`)).body as ProfileChangeDetails
const suggest = async (person: number, section: string, changes: object) =>
  ((await send(person, "POST", `/${section}`, changes)).body as { id: string })
    .id

it("shows a request to its sender and HR, and to nobody else", async () => {
  const id = await suggest(employee, "personal", {
    spouseName: "Sample 333",
  })

  expect((await lists(employee)).mine).toMatchObject([
    { id, fields: ["spouseName"] },
  ])
  expect((await lists(employee)).toDecide).toEqual([])
  expect((await lists(hr)).toDecide).toMatchObject([
    { id, employee: { code: "NZ-0003" }, section: "personal" },
  ])
  for (const person of [colleague, manager, admin]) {
    expect(await lists(person)).toMatchObject({
      toDecide: [],
      waitingForOthers: [],
      mine: [],
      decided: [],
    })
    expect((await send(person, "GET", `/${id}`)).status).toBe(404)
  }
})

it("shows the values, and logs HR looking at them", async () => {
  const [{ id }] = (await lists(employee)).mine
  expect(await details(employee, id)).toMatchObject({
    isMine: true,
    canDecide: false,
  })
  expect(await details(hr, id)).toMatchObject({
    isMine: false,
    canDecide: true,
    changes: [{ field: "spouseName", before: null, after: "Sample 333" }],
  })

  const views = await db
    .select()
    .from(activityLog)
    .where(eq(activityLog.action, "request.viewed"))
  expect(views).toHaveLength(1)
  expect(JSON.stringify(views)).not.toContain("Sample 333")
})

it("tells HR when the record changed after the request was sent", async () => {
  const [{ id }] = (await lists(employee)).mine
  await app.request(
    "/api/employees/NZ-0003/personal",
    {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "Test-Sign-In": sampleSignIn(hr),
      },
      body: JSON.stringify({ spouseName: "Sample 444" }),
    },
    { APP_ENV: "test" }
  )

  expect((await details(hr, id)).changes[0].now).toBe("Sample 444")
  expect(await send(hr, "POST", `/${id}/decision`, { approve: true })).toEqual({
    status: 409,
    body: { error: "record_changed" },
  })
  expect(
    (
      await send(hr, "POST", `/${id}/decision`, {
        approve: true,
        evenIfRecordChanged: true,
      })
    ).status
  ).toBe(204)
  expect(await details(employee, id)).toMatchObject({
    status: "approved",
    decidedBy: { name: "Ayesha Sample", code: "NZ-0001" },
  })
  expect((await lists(hr)).decided.map((r) => r.id)).toEqual([id])
})

it("sends HR's own request to another HR person or an admin", async () => {
  const id = await suggest(hr, "personal", { bloodGroup: "B+" })

  expect((await lists(hr)).toDecide).toEqual([])
  expect((await details(hr, id)).canDecide).toBe(false)
  for (const person of [secondHr, admin]) {
    expect((await lists(person)).toDecide.map((r) => r.id)).toEqual([id])
  }

  expect(
    (
      await send(admin, "POST", `/${id}/decision`, {
        approve: false,
        reason: "",
      })
    ).body
  ).toEqual({ error: "reason_needed" })
  await send(admin, "POST", `/${id}/decision`, {
    approve: false,
    reason: "Please check it",
  })
  expect(await details(hr, id)).toMatchObject({
    status: "refused",
    reason: "Please check it",
    decidedBy: { name: "Farid Specimen", code: "NZ-0006" },
  })
})

it("says when nobody can answer the only HR person", async () => {
  const id = await suggest(hr, "personal", { gender: "Other" })
  expect(await details(hr, id)).toMatchObject({ nobodyCanAnswer: false })
  const others = ne(users.authUserId, sampleSignIn(hr))
  await db.update(users).set({ disabledAt: new Date() }).where(others)
  expect(await details(hr, id)).toMatchObject({ nobodyCanAnswer: true })
  await db.update(users).set({ disabledAt: null }).where(others)
  await send(hr, "POST", `/${id}/withdraw`)
})

it("names a wrong field, and refuses a second request for a section", async () => {
  expect(
    await send(employee, "POST", "/personal", { dateOfBirth: "abc" })
  ).toEqual({
    status: 422,
    body: { error: "invalid", fields: ["dateOfBirth"] },
  })

  const id = await suggest(employee, "personal", { gender: "Other" })
  expect(
    (await send(employee, "POST", "/personal", { gender: "Male" })).body
  ).toEqual({ error: "already_pending" })
  expect((await send(hr, "POST", `/${id}/withdraw`)).status).toBe(404)
  expect((await send(employee, "POST", `/${id}/withdraw`)).status).toBe(204)
  expect((await lists(hr)).toDecide).toEqual([])
  expect((await details(employee, id)).status).toBe("withdrawn")
})

it("keeps private values out of the activity log", async () => {
  const entries = await db
    .select()
    .from(activityLog)
    .where(and(eq(activityLog.action, "request.sent")))
    .orderBy(desc(activityLog.id))
  expect(entries.length).toBeGreaterThan(0)
  expect(JSON.stringify(entries)).not.toContain("B+")
})

it("exports other people's requests for HR, without values or reasons", async () => {
  const id = await suggest(employee, "personal", { fatherName: "Secret 444" })
  for (const person of [employee, manager, admin]) {
    expect((await send(person, "POST", "/export", { ids: null })).status).toBe(
      403
    )
  }
  const read = async (wanted: string[] | null) =>
    (await send(hr, "POST", "/export", { ids: wanted }))
      .body as ExportedRequest[]
  expect(await read([id])).toMatchObject([
    { request: { id, status: "pending" }, answer: null },
  ])
  const reason = "Private words"
  await send(hr, "POST", `/${id}/decision`, { approve: false, reason })
  const [answered] = await read([id])
  expect(answered).toMatchObject({
    request: { status: "refused" },
    managerApproval: null,
    answer: { by: { code: "NZ-0001" } },
  })
  expect(JSON.stringify(answered)).not.toMatch(/Secret|Private/)

  const { toDecide, waitingForOthers, decided } = await lists(hr)
  expect(await read(null)).toHaveLength(
    toDecide.length + waitingForOthers.length + decided.length
  )
  const [logged] = await db
    .select()
    .from(activityLog)
    .where(eq(activityLog.action, "requests.exported"))
  expect(logged.details).toEqual({ count: 1 })
})
