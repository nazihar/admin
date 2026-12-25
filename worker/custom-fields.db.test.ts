import { afterAll, beforeAll, expect, it } from "vitest"

import {
  addSampleData,
  sampleSignIn,
  noAuth,
  testIdentify,
} from "../db/sample-data"
import { freshDatabase } from "../db/test-database"
import type { CustomField } from "../shared/custom-fields"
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
const teamMember = 3
const others = [2, teamMember, 5, 6]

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

const field = async (name: string) =>
  ((await send(hr, "GET", "/custom-fields")).body as CustomField[]).find(
    (known) => known.name === name
  )!
const answersFor = async (person: number) =>
  (
    (await send(person, "GET", "/employees/NZ-0003")).body as EmployeeRecord
  ).customFields?.map(({ name, value }) => [name, value])
const answer = async (name: string, value: string | null, person = hr) =>
  send(person, "PATCH", "/employees/NZ-0003/customFields", {
    [(await field(name)).id]: value,
  })

const size = {
  name: "Shirt size",
  kind: "choice",
  choices: ["S", "M", "M"],
  employeeCanSee: true,
}
const locker = {
  name: "Locker",
  kind: "text",
  choices: [],
  employeeCanSee: false,
}

it("only HR can see and add fields", async () => {
  for (const person of others) {
    expect((await send(person, "GET", "/custom-fields")).status).toBe(403)
    expect((await send(person, "POST", "/custom-fields", size)).status).toBe(
      403
    )
  }
  expect((await send(hr, "POST", "/custom-fields", size)).status).toBe(204)
  expect((await send(hr, "POST", "/custom-fields", locker)).status).toBe(204)
  expect((await field("Shirt size")).choices).toEqual(["S", "M"])

  const again = { ...locker, name: "LOCKER" }
  expect((await send(hr, "POST", "/custom-fields", again)).body).toEqual({
    error: "name_taken",
    fields: ["name"],
  })
  const empty = { ...size, name: "Other", choices: [] }
  expect((await send(hr, "POST", "/custom-fields", empty)).body).toEqual({
    error: "invalid",
    fields: ["choices"],
  })
})

it("only HR can answer, with a valid value", async () => {
  for (const person of others) {
    expect((await answer("Locker", "12", person)).status).toBe(403)
  }
  expect((await answer("Locker", "12")).status).toBe(204)
  expect((await answer("Shirt size", "XXL")).body).toEqual({
    error: "invalid",
    fields: [(await field("Shirt size")).id],
  })
  expect((await answer("Shirt size", "M")).status).toBe(204)
})

it("shows the employee only what HR opened, and others nothing", async () => {
  expect(await answersFor(hr)).toEqual([
    ["Shirt size", "M"],
    ["Locker", "12"],
  ])
  expect(await answersFor(teamMember)).toEqual([["Shirt size", "M"]])
  for (const person of [2, 5, 6]) {
    expect(await answersFor(person)).toBeUndefined()
  }
})

it("keeps answers when a field is switched off", async () => {
  const { id } = await field("Shirt size")
  await send(hr, "PATCH", `/custom-fields/${id}`, { active: false })
  expect(await answersFor(hr)).toContainEqual(["Shirt size", "M"])
  expect(await answersFor(teamMember)).toEqual([])

  await answer("Shirt size", null)
  expect(await answersFor(hr)).toEqual([["Locker", "12"]])
})
