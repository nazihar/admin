import { eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it } from "vitest"

import {
  addSampleData,
  sampleSignIn,
  noAuth,
  testIdentify,
} from "../db/sample-data"
import { activityLog, users } from "../db/schema"
import { freshDatabase } from "../db/test-database"
import type { ActivityPage } from "../shared/activity"
import { createApp } from "./app"

const { db, close } = await freshDatabase()
afterAll(close)

const app = createApp({
  connectAuth: noAuth,
  identify: testIdentify,
  openDatabase: () => Promise.resolve({ db, close: () => Promise.resolve() }),
})

const hr = 1
const admin = 6

const get = (person: number, query = "") =>
  app.request(
    `/api/activity${query}`,
    { headers: { "Test-Sign-In": sampleSignIn(person) } },
    { APP_ENV: "test" }
  )
const page = async (query = "") =>
  (await get(admin, query)).json() as Promise<ActivityPage>

beforeAll(async () => {
  await addSampleData(db)
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.authUserId, sampleSignIn(hr)))
  const by = { actorId: user.id, employeeId: user.employeeId }
  await db.insert(activityLog).values([
    ...Array.from({ length: 55 }, () => ({
      ...by,
      action: "employee.edited",
      details: { part: "work", fields: ["fullName"] },
    })),
    {
      ...by,
      action: "status.changed",
      details: { effectiveFrom: "2999-01-01", status: "left" },
    },
    { ...by, action: "official_id.revealed", details: { field: "nid" } },
  ])
})

it("is for admins only", async () => {
  expect((await get(hr)).status).toBe(403)
  expect((await get(admin)).status).toBe(200)
})

it("names what was looked at, but not what a status became", async () => {
  const { entries } = await page()
  expect(entries[0]).toMatchObject({
    actor: { name: "Ayesha Sample", code: "NZ-0001" },
    action: "official_id.revealed",
    employee: { code: "NZ-0001" },
    about: ["nid"],
  })
  expect(entries[1]).toMatchObject({ action: "status.changed", about: [] })
  expect(JSON.stringify(entries[1])).not.toMatch(/left|2999/)
})

it("goes back page by page without gaps", async () => {
  const first = await page()
  expect(first.entries).toHaveLength(50)
  const second = await page(`?before=${first.before}`)
  expect(second.entries).toHaveLength(7)
  expect(second.before).toBeNull()
  const ids = [...first.entries, ...second.entries].map(({ id }) => id)
  expect(new Set(ids).size).toBe(57)
})

it("filters by one or more kinds", async () => {
  expect((await page("?kind=looked")).entries).toHaveLength(1)
  expect((await page("?kind=logins")).entries).toEqual([])
  expect((await page("?kind=looked&kind=records")).entries).toHaveLength(50)
  expect((await get(admin, "?kind=other")).status).toBe(422)
})

it("offers everyone for the filter, also people who left", async () => {
  const response = await get(admin, "/people")
  const people = (await response.json()) as { code: string }[]
  expect(people.map(({ code }) => code)).toContain("NZ-0007")
  expect((await get(2, "/people")).status).toBe(403)
})

it("filters by person and by day in the office", async () => {
  expect((await page("?person=NZ-0001")).entries).toHaveLength(50)
  expect((await page("?person=NZ-0002")).entries).toEqual([])

  const [admins] = await db
    .select()
    .from(users)
    .where(eq(users.authUserId, sampleSignIn(admin)))
  await db.insert(activityLog).values(
    [
      // Late on 1 May and just after midnight on 2 May in Dhaka.
      { at: new Date("2026-05-01T17:59:00Z"), action: "employee.viewed" },
      { at: new Date("2026-05-01T18:01:00Z"), action: "employee.viewed" },
    ].map((row) => ({
      ...row,
      actorId: admins.id,
      employeeId: admins.employeeId,
    }))
  )
  const count = async (query: string) => (await page(query)).entries.length
  expect(await count("?from=2026-05-01&to=2026-05-01")).toBe(1)
  expect(await count("?from=2026-05-01&to=2026-05-02")).toBe(2)
  expect(await count("?to=2026-05-02&person=NZ-0006")).toBe(2)
  expect(await count("?to=2026-05-02&person=NZ-0001")).toBe(0)
  expect((await get(admin, "?from=soon")).status).toBe(422)
})
