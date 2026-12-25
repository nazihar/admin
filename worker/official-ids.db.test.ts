import { desc } from "drizzle-orm"
import { afterAll, beforeAll, expect, it } from "vitest"

import {
  addSampleData,
  sampleSignIn,
  noAuth,
  testIdentify,
} from "../db/sample-data"
import { activityLog, officialIds } from "../db/schema"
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
    {
      APP_ENV: "test",
      ID_ENCRYPTION_KEY: "made-up key for tests, long enough to be accepted",
    }
  )
  const text = await response.text()
  return {
    status: response.status,
    body: (text ? JSON.parse(text) : null) as unknown,
  }
}

const save = (person: number, body: unknown) =>
  send(person, "PATCH", "NZ-0003/officialIds", body)
const reveal = (person: number, field = "nid") =>
  send(person, "POST", `NZ-0003/officialIds/${field}/reveal`)
const saved = async (person: number) =>
  ((await send(person, "GET", "NZ-0003")).body as EmployeeRecord).officialIds
const lastLog = async () => {
  const [entry] = await db
    .select()
    .from(activityLog)
    .orderBy(desc(activityLog.id))
    .limit(1)
  return entry
}

it("only HR can save, and the database holds nothing readable", async () => {
  for (const person of [colleague, teamMember, manager, admin]) {
    expect((await save(person, { nid: "1234567890" })).status).toBe(403)
  }
  expect((await save(hr, { nid: "123 456-7890" })).status).toBe(204)

  const [row] = await db.select().from(officialIds)
  expect(Buffer.from(row.nidEncrypted!).toString()).not.toContain("1234567890")
  const entry = await lastLog()
  expect(entry.details).toEqual({ part: "officialIds", fields: ["nid"] })
})

it("the record says what is saved, without the number", async () => {
  const expected = { nid: true, passport: false, tin: false }
  expect(await saved(hr)).toEqual(expected)
  expect(await saved(teamMember)).toEqual(expected)
  for (const person of [colleague, manager, admin]) {
    expect(await saved(person)).toBeUndefined()
  }
})

it("HR and the person can see the number, and each look is logged", async () => {
  for (const person of [hr, teamMember]) {
    const before = (await lastLog()).id
    expect((await reveal(person)).body).toEqual({ value: "1234567890" })
    const entry = await lastLog()
    expect(entry.id).toBeGreaterThan(before)
    expect(entry.action).toBe("official_id.revealed")
    expect(entry.details).toEqual({ field: "nid" })
  }
  for (const person of [colleague, manager, admin]) {
    expect((await reveal(person)).status).toBe(403)
  }
})

it("HR can't change their own", async () => {
  const response = await send(hr, "PATCH", "NZ-0001/officialIds", {
    nid: "1234567890",
  })
  expect(response.status).toBe(403)
})

it("names the wrong numbers and saves none of them", async () => {
  const wrong = { nid: "123", passport: "A1234567", tin: "12" }
  const response = await save(hr, wrong)
  expect(response.status).toBe(422)
  expect(response.body).toEqual({ error: "invalid", fields: ["nid", "tin"] })
  expect((await saved(hr))?.passport).toBe(false)
})

it("removes one number and leaves the others", async () => {
  await save(hr, { passport: "a1234567" })
  expect((await reveal(hr, "passport")).body).toEqual({ value: "A1234567" })
  expect((await save(hr, { nid: null })).status).toBe(204)
  expect(await saved(hr)).toEqual({ nid: false, passport: true, tin: false })
  expect((await reveal(hr)).status).toBe(404)
  expect((await reveal(hr, "salary")).status).toBe(404)

  const [row] = await db.select().from(officialIds)
  expect(row.nidEncrypted).toBeNull()
})
