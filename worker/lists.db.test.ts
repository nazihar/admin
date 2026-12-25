import { desc } from "drizzle-orm"
import { afterAll, beforeAll, expect, it } from "vitest"

import {
  addSampleData,
  sampleSignIn,
  noAuth,
  testIdentify,
} from "../db/sample-data"
import { activityLog } from "../db/schema"
import { freshDatabase } from "../db/test-database"
import type { EmployeeRecord } from "../shared/employees"
import type { Lists } from "../shared/lists"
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

const departments = async () =>
  ((await send(hr, "GET", "/lists")).body as Lists).departments
const idOf = async (name: string) =>
  (await departments()).find((entry) => entry.name === name)!.id

it("is for HR only", async () => {
  const accounts = await idOf("Accounts")
  // A colleague, a manager and an admin who is not in HR.
  for (const person of [2, 5, 6]) {
    const results = [
      await send(person, "GET", "/lists"),
      await send(person, "POST", "/lists/departments", { name: "New" }),
      await send(person, "PATCH", `/lists/departments/${accounts}`, {
        active: false,
      }),
    ]
    expect(results.map(({ status }) => status)).toEqual([
      // An admin needs the lists for the record of someone in HR.
      person === 6 ? 200 : 403,
      403,
      403,
    ])
  }
})

it("adds an entry and logs who did it", async () => {
  const added = await send(hr, "POST", "/lists/departments", {
    name: " Marketing ",
  })
  expect(added.status).toBe(201)
  expect((await departments()).map(({ name }) => name)).toContain("Marketing")

  const [entry] = await db
    .select()
    .from(activityLog)
    .orderBy(desc(activityLog.id))
    .limit(1)
  expect(entry).toMatchObject({
    action: "list.added",
    details: { list: "departments", name: "Marketing" },
  })
})

it("refuses the same name in other capitals, and an empty one", async () => {
  const taken = {
    status: 409,
    body: { error: "name_taken", fields: ["name"] },
  }
  expect(
    await send(hr, "POST", "/lists/departments", { name: "accounts" })
  ).toEqual(taken)
  expect(
    await send(hr, "PATCH", `/lists/departments/${await idOf("IT")}`, {
      name: "SALES",
    })
  ).toEqual(taken)
  expect(
    (await send(hr, "POST", "/lists/departments", { name: " " })).status
  ).toBe(422)
})

it("keeps a renamed or switched off entry on the records that use it", async () => {
  const id = await idOf("IT")
  await send(hr, "PATCH", `/lists/departments/${id}`, {
    name: "Technology",
    active: false,
  })

  expect((await departments()).find((entry) => entry.id === id)).toEqual({
    id,
    name: "Technology",
    active: false,
  })
  const { body } = await send(hr, "GET", "/employees/NZ-0003")
  expect((body as EmployeeRecord).job.current?.department).toBe("Technology")
})

it("knows only its own lists and entries", async () => {
  const nobody = "00000000-0000-4000-8000-000000000000"
  expect(
    (await send(hr, "POST", "/lists/employees", { name: "New" })).status
  ).toBe(404)
  expect(
    (await send(hr, "PATCH", `/lists/departments/${nobody}`, { name: "New" }))
      .status
  ).toBe(404)
})
