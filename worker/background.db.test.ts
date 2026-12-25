import { desc } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import {
  addSampleData,
  sampleSignIn,
  noAuth,
  testIdentify,
} from "../db/sample-data"
import { activityLog } from "../db/schema"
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
const others = [colleague, teamMember, manager, admin]

async function send(
  person: number,
  method: string,
  path: string,
  body?: unknown
) {
  const response = await app.request(
    `/api/employees/NZ-0003${path}`,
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
const record = async (person: number) =>
  (await send(person, "GET", "")).body as EmployeeRecord

const school = { qualification: "BSc", institution: "Sample", year: 2015 }
const employer = {
  company: "Example Ltd",
  designation: null,
  startedOn: "2016-01-01",
  endedOn: "2020-01-01",
}

describe("background", () => {
  it("only HR can save it, and it replaces both lists", async () => {
    const lists = {
      education: [{ ...school, qualification: "HSC", year: 2011 }, school],
      employers: [employer],
    }
    for (const person of others) {
      expect((await send(person, "PUT", "/background", lists)).status).toBe(403)
    }
    expect((await send(hr, "PUT", "/background", lists)).status).toBe(204)
    const saved = (await record(teamMember)).background
    expect(saved?.education.map(({ year }) => year)).toEqual([2015, 2011])
    expect(saved?.employers).toEqual([employer])

    await send(hr, "PUT", "/background", { education: [school], employers: [] })
    expect((await record(hr)).background).toEqual({
      education: [school],
      employers: [],
    })
  })

  it("names the exact field that is wrong", async () => {
    const { status, body } = await send(hr, "PUT", "/background", {
      education: [school, { ...school, year: 20 }],
      employers: [{ ...employer, endedOn: "2015-01-01" }],
    })
    expect(status).toBe(422)
    expect(body).toEqual({
      error: "invalid",
      fields: ["education.1.year", "employers.0.endedOn"],
    })
  })
})

describe("consent", () => {
  const consent = { givenOn: "2026-01-04", wording: "Sample wording" }

  it("only HR can add one, and never for a future date", async () => {
    for (const person of others) {
      expect((await send(person, "POST", "/consents", consent)).status).toBe(
        403
      )
    }
    const future = { ...consent, givenOn: "2999-01-01" }
    expect((await send(hr, "POST", "/consents", future)).status).toBe(409)
    expect((await send(hr, "POST", "/consents", consent)).status).toBe(204)
  })

  it("keeps a withdrawn one, with both dates", async () => {
    const [{ id }] = (await record(hr)).consents!
    const withdraw = (person: number, withdrawnOn: string) =>
      send(person, "POST", `/consents/${id}/withdraw`, { withdrawnOn })

    expect((await withdraw(teamMember, "2026-02-01")).status).toBe(403)
    expect((await withdraw(hr, "2026-01-01")).status).toBe(409)
    expect((await withdraw(hr, "2026-02-01")).status).toBe(204)
    expect((await withdraw(hr, "2026-02-02")).status).toBe(409)
    expect((await record(teamMember)).consents).toEqual([
      { ...consent, id, withdrawnOn: "2026-02-01" },
    ])
  })
})

describe("HR notes", () => {
  it("only HR can write and read them, and the log has no text", async () => {
    const note = { note: "Sample private note" }
    for (const person of others) {
      expect((await send(person, "POST", "/notes", note)).status).toBe(403)
    }
    expect((await send(hr, "POST", "/notes", note)).status).toBe(204)
    const [entry] = await db
      .select()
      .from(activityLog)
      .orderBy(desc(activityLog.id))
      .limit(1)
    expect(entry).toMatchObject({ action: "hr_note.added", details: {} })

    expect((await record(hr)).hrNotes).toMatchObject([
      { ...note, author: { name: "Ayesha Sample", code: "NZ-0001" } },
    ])
    for (const person of others) {
      expect(await record(person)).not.toHaveProperty("hrNotes")
    }
  })
})
