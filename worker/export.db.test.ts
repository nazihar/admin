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
  customFields,
  customValues,
  employees,
} from "../db/schema"
import { freshDatabase } from "../db/test-database"
import type { ExportedPerson } from "../shared/export"
import type { Home } from "../shared/home"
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
const admin = 6

const send = (person: number, include: string[]) =>
  app.request(
    "/api/employees/export",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Test-Sign-In": sampleSignIn(person),
      },
      body: JSON.stringify({ include }),
    },
    { APP_ENV: "test" }
  )
const people = async (include: string[]) =>
  (await send(hr, include)).json() as Promise<ExportedPerson[]>
const homeOf = async (person: number) =>
  (
    await app.request(
      "/api/home",
      { headers: { "Test-Sign-In": sampleSignIn(person) } },
      { APP_ENV: "test" }
    )
  ).json() as Promise<Home>

it("is for HR only", async () => {
  for (const person of [2, 5, admin]) {
    expect((await send(person, [])).status).toBe(403)
  }
})

it("has only work details unless HR asks for more", async () => {
  const everyone = await people([])
  expect(everyone).toHaveLength(7)
  expect(Object.keys(everyone[2])).toEqual(["work"])
  expect(everyone[2].work).toMatchObject({
    code: "NZ-0003",
    department: "IT",
    status: "probation",
    managerCode: "NZ-0005",
  })
})

it("keeps religion apart from the other personal details", async () => {
  const [person] = await people(["personal", "personalContact"])
  expect(person.personal).toHaveProperty("gender")
  expect(JSON.stringify(person)).not.toMatch(/religion/i)
  expect(person.personalContact?.primaryMobile).toBe("01000 000001")

  expect((await people(["religion"]))[0]).toMatchObject({
    religion: "Sample religion",
  })
  expect((await send(hr, ["nid"])).status).toBe(422)
})

it("can include people who have left", async () => {
  const codes = (await people(["left"])).map(({ work }) => work.code)
  expect(codes).toContain("NZ-0007")
})

it("logs each export and tells admins", async () => {
  await people(["emergencyContacts"])
  const [entry] = await db
    .select()
    .from(activityLog)
    .orderBy(desc(activityLog.id))
    .limit(1)
  expect(entry).toMatchObject({
    action: "employees.exported",
    details: { sections: ["work", "emergencyContacts"], count: 7 },
  })

  expect((await homeOf(admin)).exports?.[0]).toMatchObject({
    person: { name: "Ayesha Sample", code: "NZ-0001" },
  })
  expect(await homeOf(hr)).not.toHaveProperty("exports")
})

it("has HR's own fields when asked, switched-off ones left out", async () => {
  const [used] = await db
    .insert(customFields)
    .values([
      { name: "Bus route", kind: "text" },
      { name: "Old field", kind: "text", active: false },
    ])
    .returning()
  const [first] = await db
    .select()
    .from(employees)
    .where(eq(employees.number, 1))
  await db
    .insert(customValues)
    .values({ employeeId: first.id, fieldId: used.id, value: "12" })

  const everyone = await people(["customFields"])
  expect(everyone[0].customFields).toEqual([{ name: "Bus route", value: "12" }])
  expect(everyone[1].customFields).toEqual([{ name: "Bus route", value: null }])
  expect((await people([]))[0]).not.toHaveProperty("customFields")
})
