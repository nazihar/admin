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
import type { LeaveSettings } from "../shared/leave-settings"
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
const others = [2, 3, 5, 6]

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

const settings = async () =>
  (await send(hr, "GET", "/leave-settings")).body as LeaveSettings
const typeNamed = async (name: string) =>
  (await settings()).types.find((type) => type.name === name)!

const study = {
  name: "Study leave",
  grant: "yearly",
  daysPerYear: 2.5,
  workDaysPerDay: null,
  mostDays: null,
  countsDaysOff: false,
  partFirstYear: true,
  instructions: " ",
}

it("starts with the legal minimums and a Friday and Saturday weekend", async () => {
  const { types, weekend, holidays } = await settings()
  expect(
    types.map(({ name, daysPerYear, workDaysPerDay, mostDays }) => [
      name,
      daysPerYear,
      workDaysPerDay,
      mostDays,
    ])
  ).toEqual([
    ["Casual leave", 10, null, null],
    ["Sick leave", 14, null, null],
    ["Annual leave", null, 18, 60],
    ["Maternity leave", null, null, null],
    ["Leave without pay", null, null, null],
  ])
  expect(
    types.filter(({ partFirstYear }) => partFirstYear).map(({ name }) => name)
  ).toEqual(["Casual leave"])
  expect(weekend).toEqual([5, 6])
  expect(holidays).toEqual([])
})

it("is for HR only", async () => {
  const { id } = await typeNamed("Casual leave")
  const holiday = {
    name: "Sample day",
    startsOn: "2027-01-05",
    endsOn: "2027-01-05",
  }
  for (const person of others) {
    const answers = [
      await send(person, "GET", "/leave-settings"),
      await send(person, "POST", "/leave-types", study),
      await send(person, "PATCH", `/leave-types/${id}`, { daysPerYear: 99 }),
      await send(person, "POST", "/holidays", holiday),
      await send(person, "DELETE", "/holidays/2027-01-05"),
      await send(person, "PATCH", "/working-week", { weekend: [] }),
    ]
    expect(answers.map(({ status }) => status)).toEqual(Array(6).fill(403))
  }
})

it("adds a type once, with the numbers its kind needs", async () => {
  expect((await send(hr, "POST", "/leave-types", study)).status).toBe(204)
  expect(await typeNamed("Study leave")).toMatchObject({
    daysPerYear: 2.5,
    instructions: null,
    active: true,
  })
  expect(
    (await send(hr, "POST", "/leave-types", { ...study, name: "STUDY leave" }))
      .body
  ).toEqual({ error: "name_taken", fields: ["name"] })
  expect(
    (await send(hr, "POST", "/leave-types", { ...study, grant: "earned" })).body
  ).toEqual({
    error: "invalid",
    fields: ["partFirstYear"],
  })
  const whole = { ...study, partFirstYear: false }
  expect(
    (await send(hr, "POST", "/leave-types", { ...whole, grant: "earned" })).body
  ).toEqual({
    error: "invalid",
    fields: ["daysPerYear", "workDaysPerDay", "mostDays"],
  })
})

it("changes a type, but not how it gives days", async () => {
  const { id } = await typeNamed("Casual leave")
  const change = (body: unknown) =>
    send(hr, "PATCH", `/leave-types/${id}`, body)

  expect((await change({ daysPerYear: 12 })).status).toBe(204)
  expect((await typeNamed("Casual leave")).daysPerYear).toBe(12)
  expect((await change({ daysPerYear: null })).body).toEqual({
    error: "invalid",
    fields: ["daysPerYear"],
  })
  expect((await change({ grant: "none" })).status).toBe(422)

  const [entry] = await db
    .select()
    .from(activityLog)
    .orderBy(desc(activityLog.id))
    .limit(1)
  expect(entry).toMatchObject({
    action: "leave_type.changed",
    details: { field: "Casual leave", changes: { daysPerYear: 12 } },
  })
})

it("saves a holiday of several days as one row for each day", async () => {
  const add = (startsOn: string, endsOn: string) =>
    send(hr, "POST", "/holidays", { name: "Sample feast", startsOn, endsOn })

  expect((await add("2027-02-27", "2027-03-01")).status).toBe(204)
  expect((await settings()).holidays.map(({ date }) => date)).toEqual([
    "2027-02-27",
    "2027-02-28",
    "2027-03-01",
  ])

  // One of the days is taken, so none is added.
  expect((await add("2027-03-01", "2027-03-02")).status).toBe(409)
  expect((await settings()).holidays).toHaveLength(3)
  expect((await add("2027-04-02", "2027-04-01")).status).toBe(422)
  expect((await add("2027-04-01", "2027-04-15")).status).toBe(422)

  expect((await send(hr, "DELETE", "/holidays/2027-02-28")).status).toBe(204)
  expect((await send(hr, "DELETE", "/holidays/2027-02-28")).status).toBe(404)
  expect((await settings()).holidays).toHaveLength(2)
})

it("shows the holidays to everyone who can sign in", async () => {
  for (const person of [hr, ...others]) {
    expect(await send(person, "GET", "/holidays")).toEqual({
      status: 200,
      body: [
        { date: "2027-02-27", name: "Sample feast" },
        { date: "2027-03-01", name: "Sample feast" },
      ],
    })
  }
  const signedOut = await app.request("/api/holidays", {}, { APP_ENV: "test" })
  expect(signedOut.status).toBe(401)
})

it("changes the weekend, but keeps at least one working day", async () => {
  const change = (body: unknown) => send(hr, "PATCH", "/working-week", body)
  expect((await change({ weekend: [5, 5] })).status).toBe(204)
  expect((await change({ startsOn: "2027-01-01" })).status).toBe(204)
  expect(await settings()).toMatchObject({
    weekend: [5],
    startsOn: "2027-01-01",
  })
  expect((await change({ weekend: [0, 1, 2, 3, 4, 5, 6] })).status).toBe(422)
})
