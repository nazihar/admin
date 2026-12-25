import { desc, eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it } from "vitest"

import {
  addSampleData,
  sampleSignIn,
  noAuth,
  testIdentify,
} from "../db/sample-data"
import { activityLog, employees, statusHistory } from "../db/schema"
import { freshDatabase } from "../db/test-database"
import type { EmployeeRecord } from "../shared/employees"
import { formatDate } from "../shared/format-date"
import { addDays } from "../shared/leave-days"
import type {
  LetterDetails,
  LetterTemplate,
  LetterText,
} from "../shared/letters"
import { officeToday } from "../shared/today"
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
const others = [2, 3, 5, admin]
const today = officeToday()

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

const templates = async () =>
  (await send(hr, "GET", "/letter-templates")).body as LetterTemplate[]
const templateCalled = async (name: string) =>
  (await templates()).find((template) => template.name === name)!
const path = "/employees/NZ-0003/letters"
const draft = async (name: string) =>
  send(hr, "POST", `${path}/draft`, {
    templateId: (await templateCalled(name)).id,
  })
const lastAction = async () => {
  const [entry] = await db
    .select()
    .from(activityLog)
    .orderBy(desc(activityLog.id))
    .limit(1)
  return entry
}

const letter = { title: "Sample letter", body: "Dear Champa,\n\nThank you." }

it("is for HR only", async () => {
  const [template] = await templates()
  const saved = await send(hr, "POST", path, letter)
  const { id } = saved.body as { id: string }
  for (const person of others) {
    const answers = [
      await send(person, "GET", "/letter-templates"),
      await send(person, "POST", "/letter-templates", {
        name: "Other",
        body: "Other",
      }),
      await send(person, "PATCH", `/letter-templates/${template.id}`, {
        active: false,
      }),
      await send(person, "POST", `${path}/draft`, { templateId: template.id }),
      await send(person, "POST", path, letter),
      await send(person, "GET", `/letters/${id}`),
      await send(person, "DELETE", `/letters/${id}`),
    ]
    // An admin writes letters for people in HR, so they get the templates.
    const [list, one] = person === admin ? [200, 404] : [403, 403]
    expect(answers.map(({ status }) => status)).toEqual([
      ...[list, 403, 403, 403, 403],
      ...[one, one],
    ])
  }
  const own = (await send(3, "GET", "/employees/NZ-0003")).body
  expect(own).not.toHaveProperty("letters")
})

it("lets an admin write, open and remove a letter of someone in HR", async () => {
  const about = "/employees/NZ-0001/letters"
  const { status, body } = await send(admin, "POST", about, letter)
  expect(status).toBe(201)
  const { id } = body as { id: string }
  expect((await send(hr, "GET", `/letters/${id}`)).status).toBe(404)
  expect((await send(admin, "GET", `/letters/${id}`)).status).toBe(200)
  expect((await send(admin, "DELETE", `/letters/${id}`)).status).toBe(204)
})

it("fills in a template, and logs that the address was used", async () => {
  const { body } = await draft("Appointment letter")
  const { title, body: text } = body as LetterText
  expect(title).toBe("Appointment letter")
  expect(text).toContain("Dear Champa Testwala,")
  expect(text).toContain("3 Example Road, Dhaka")
  expect(text).toContain("as Software Engineer in the IT department")
  expect(text).toContain("from 4 January 2026")
  expect(text).toContain(formatDate(today))
  expect(text).toContain("[Monthly salary]")
  expect(await lastAction()).toMatchObject({
    action: "employee.viewed",
    details: { sections: ["personalContact"] },
  })
})

it("knows the last day only when someone is leaving", async () => {
  const text = async () =>
    ((await draft("Release letter")).body as LetterText).body
  expect(await text()).toContain("is [Last day].")
  const [champa] = await db
    .select()
    .from(employees)
    .where(eq(employees.number, 3))
  await db.insert(statusHistory).values({
    employeeId: champa.id,
    effectiveFrom: addDays(today, 11),
    status: "left",
  })
  expect(await text()).toContain(`is ${formatDate(addDays(today, 10))}.`)
})

it("saves a letter, logs each view, and removes it", async () => {
  const saved = await send(hr, "POST", path, letter)
  expect(saved.status).toBe(201)
  const { id } = saved.body as { id: string }
  const opened = (await send(hr, "GET", `/letters/${id}`)).body as LetterDetails
  expect(opened).toMatchObject({
    ...letter,
    employee: { code: "NZ-0003" },
    writtenBy: { name: "Ayesha Sample", code: "NZ-0001" },
  })
  expect(await lastAction()).toMatchObject({ action: "letter.viewed" })

  const listed = async () =>
    (
      (await send(hr, "GET", "/employees/NZ-0003")).body as EmployeeRecord
    ).letters?.map((one) => one.id)
  expect(await listed()).toContain(id)
  expect((await send(hr, "DELETE", `/letters/${id}`)).status).toBe(204)
  expect(await listed()).not.toContain(id)
  expect((await send(hr, "GET", `/letters/${id}`)).status).toBe(404)
})

it("doesn't let HR write a letter about themselves", async () => {
  const own = "/employees/NZ-0001/letters"
  expect((await send(hr, "POST", own, letter)).status).toBe(403)
})

it("changes templates, and doesn't offer one that is off", async () => {
  const add = (name: string) =>
    send(hr, "POST", "/letter-templates", { name, body: "Dear [Full name]," })
  expect((await add("Promotion letter")).status).toBe(204)
  expect(await add("promotion LETTER")).toEqual({
    status: 409,
    body: { error: "name_taken", fields: ["name"] },
  })
  const { id } = await templateCalled("Promotion letter")
  const change = { body: "Hello [Full name]", active: false }
  expect(
    (await send(hr, "PATCH", `/letter-templates/${id}`, change)).status
  ).toBe(204)
  expect(await templateCalled("Promotion letter")).toMatchObject(change)
  expect(await draft("Promotion letter")).toEqual({
    status: 422,
    body: { error: "invalid", fields: ["templateId"] },
  })
  expect((await send(hr, "PATCH", `/letter-templates/${id}`, {})).status).toBe(
    409
  )
})
