import { count, eq, gte } from "drizzle-orm"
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
  employees,
  userRoles,
  users,
} from "../db/schema"
import { freshDatabase } from "../db/test-database"
import type { EmployeeRecord } from "../shared/employees"
import type { ImportResult } from "../shared/import-result"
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
    `/api/employees/${path}`,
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
  return { status: response.status, body: (await response.json()) as unknown }
}
const importPeople = async (people: unknown[], save = true) =>
  (await send(hr, "POST", "import", { people, save })).body as ImportResult

const person = (number: number, changes: object = {}) => ({
  number,
  fullName: `Sample Person ${number}`,
  companyEmail: `new${number}@example.com`,
  primaryMobile: "01000 000000",
  joiningDate: "2024-02-01",
  department: "it",
  designation: "Tester",
  employmentType: "permanent",
  status: "confirmed",
  ...changes,
})
const howMany = async () =>
  (await db.select({ value: count() }).from(employees))[0].value

it("is for HR only", async () => {
  for (const other of [2, 5, 6]) {
    const body = { people: [person(101)], save: true }
    expect((await send(other, "POST", "import", body)).status).toBe(403)
  }
})

it("reports every problem and saves nobody", async () => {
  const before = await howMany()
  const { problems, added } = await importPeople([
    person(101),
    person(101, { companyEmail: "NEW101@example.com" }),
    person(3, { companyEmail: "PERSON2@example.com" }),
    person(104, { managerNumber: 999 }),
    person(105, { managerNumber: 105 }),
    person(106, { joiningDate: "soon", primaryMobile: "x" }),
  ])
  expect(added).toBe(false)
  expect(problems).toEqual([
    { row: 1, field: "number", code: "repeated" },
    { row: 1, field: "companyEmail", code: "repeated" },
    { row: 2, field: "number", code: "taken" },
    { row: 2, field: "companyEmail", code: "taken" },
    { row: 3, field: "managerNumber", code: "unknown" },
    { row: 4, field: "managerNumber", code: "invalid" },
    { row: 5, field: "joiningDate", code: "invalid" },
    { row: 5, field: "primaryMobile", code: "invalid" },
  ])
  expect(await howMany()).toBe(before)
})

it("only checks, until asked to save", async () => {
  const before = await howMany()
  const result = await importPeople([person(101)], false)
  expect(result).toEqual({
    problems: [],
    newNames: { departments: [], designations: ["Tester"], locations: [] },
    existingLogins: [],
    added: false,
  })
  expect(await howMany()).toBe(before)
})

it("adds everyone, with managers from the file or from before", async () => {
  const result = await importPeople([
    person(101, { managerNumber: 102, religion: "Sample religion" }),
    person(102, { managerNumber: 5, designation: "TESTER" }),
  ])
  expect(result.added).toBe(true)

  const record = async (code: string) =>
    (await send(hr, "GET", code)).body as EmployeeRecord
  const first = await record("NZ-0101")
  expect(first.job.current).toMatchObject({
    department: "IT",
    designation: "Tester",
    manager: { code: "NZ-0102" },
  })
  expect(first.personal?.religion).toBe("Sample religion")
  expect(first.employmentDates?.current?.status).toBe("confirmed")
  const second = await record("NZ-0102")
  expect(second.job.current).toMatchObject({
    designation: "Tester",
    manager: { code: "NZ-0005" },
  })
})

it("gives ordinary logins only when asked", async () => {
  const [owner] = await db
    .insert(users)
    .values({ email: "outside-owner@example.com" })
    .returning()
  await db.insert(userRoles).values({ userId: owner.id, role: "admin" })
  const before = await db.$count(users)

  await importPeople([person(110)])
  expect(await db.$count(users)).toBe(before)

  const people = [
    person(111),
    person(112),
    person(113, { companyEmail: "Outside-Owner@example.com" }),
  ]
  const { body } = await send(hr, "POST", "import", {
    people,
    save: true,
    giveLogins: true,
  })
  expect(body).toMatchObject({
    added: true,
    existingLogins: ["Outside-Owner@example.com"],
  })
  const logins = await db
    .select({ number: employees.number, role: userRoles.role })
    .from(users)
    .innerJoin(employees, eq(employees.id, users.employeeId))
    .leftJoin(userRoles, eq(userRoles.userId, users.id))
    .where(gte(employees.number, 110))
    .orderBy(employees.number)
  expect(logins).toEqual([
    { number: 111, role: null },
    { number: 112, role: null },
  ])
  // A login that may have roles is for an admin to connect.
  expect(await db.select().from(users).where(eq(users.id, owner.id))).toEqual([
    owner,
  ])
  const invited = await db
    .select({ number: employees.number })
    .from(activityLog)
    .innerJoin(employees, eq(employees.id, activityLog.employeeId))
    .where(eq(activityLog.action, "user.invited"))
    .orderBy(employees.number)
  expect(invited.map(({ number }) => number)).toEqual([111, 112])
})

it("refuses a list that is too long", async () => {
  const people = Array.from({ length: 301 }, (_, index) => person(index + 200))
  const { status } = await send(hr, "POST", "import", { people, save: false })
  expect(status).toBe(422)
})

it("checks and saves answers to HR's own fields", async () => {
  const [size, old] = await db
    .insert(customFields)
    .values([
      { name: "Shirt size", kind: "choice", choices: ["M", "XL"] },
      { name: "Old field", kind: "text", active: false },
    ])
    .returning()
  const wrong = await importPeople([
    person(120, { custom: { [size.id]: "S" } }),
    person(121, { custom: { [old.id]: "x" } }),
    person(122, { custom: { [size.id]: 5 } }),
  ])
  expect(wrong.added).toBe(false)
  expect(wrong.problems).toEqual(
    [size, old, size].map(({ id }, row) => ({
      row,
      field: `custom.${id}`,
      code: "invalid",
    }))
  )

  const right = await importPeople([
    person(120, { custom: { [size.id]: "XL" } }),
    person(121, { custom: { [size.id]: "" } }),
  ])
  expect(right.added).toBe(true)
  const answer = async (code: string) =>
    ((await send(hr, "GET", code)).body as EmployeeRecord).customFields?.find(
      ({ name }) => name === "Shirt size"
    )?.value
  expect(await answer("NZ-0120")).toBe("XL")
  expect(await answer("NZ-0121")).toBeNull()
})
