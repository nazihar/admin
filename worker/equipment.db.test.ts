import { afterAll, beforeAll, expect, it } from "vitest"

import {
  addSampleData,
  giveRole,
  sampleSignIn,
  noAuth,
  testIdentify,
} from "../db/sample-data"
import { freshDatabase } from "../db/test-database"
import type { Checklist } from "../shared/checklists"
import type { EmployeeRecord } from "../shared/employees"
import type { EquipmentDetails, EquipmentSummary } from "../shared/equipment"
import { addDays } from "../shared/leave-days"
import type { Lists } from "../shared/lists"
import { officeToday } from "../shared/today"
import { createApp } from "./app"

const { db, close } = await freshDatabase()
afterAll(close)
beforeAll(async () => {
  await addSampleData(db)
  await giveRole(db, itPerson, "it")
})

const app = createApp({
  connectAuth: noAuth,
  identify: testIdentify,
  openDatabase: () => Promise.resolve({ db, close: () => Promise.resolve() }),
})

const hr = 1
const itPerson = 4
const admin = 6
const others = [2, 3, 5]
const today = officeToday()
const daysAgo = (days: number) => addDays(today, -days)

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

const typeCalled = async (name: string) =>
  ((await send(hr, "GET", "/lists")).body as Lists).equipmentTypes.find(
    (type) => type.name === name
  )!.id
const read = async (id: string) =>
  (await send(hr, "GET", `/equipment/${id}`)).body as EquipmentDetails
const add = async (changes: Record<string, unknown> = {}) =>
  send(hr, "POST", "/equipment", {
    name: "Sample Book 14",
    typeId: await typeCalled("Laptop"),
    tag: null,
    serialNumber: null,
    note: null,
    ...changes,
  })
const idOf = ({ body }: { body: unknown }) => (body as { id: string }).id
const give = (id: string, person: string, date = today) =>
  send(hr, "POST", `/equipment/${id}/give`, { person, date })
const takeBack = (id: string, date = today, note: string | null = null) =>
  send(hr, "POST", `/equipment/${id}/return`, { date, note })

it("is for IT and HR, and admins only look", async () => {
  const id = idOf(await add())
  for (const person of [hr, itPerson, admin]) {
    expect((await send(person, "GET", "/equipment")).status).toBe(200)
    expect((await send(person, "GET", `/equipment/${id}`)).status).toBe(200)
  }
  const change = (person: number) =>
    send(person, "PATCH", `/equipment/${id}`, { name: "Sample Book 15" })
  expect((await change(admin)).status).toBe(403)
  expect((await change(itPerson)).status).toBe(204)
  const giving = { person: "NZ-0002", date: today }
  const giveAs = (person: number) =>
    send(person, "POST", `/equipment/${id}/give`, giving)
  expect((await giveAs(admin)).status).toBe(403)
  expect((await giveAs(itPerson)).status).toBe(204)
})

it("gives IT no other access than anyone else", async () => {
  const { body } = await send(itPerson, "GET", "/employees/NZ-0003")
  expect(body).toMatchObject({ relation: "other" })
  for (const section of ["equipment", "personal", "leave", "officialIds"]) {
    expect(body).not.toHaveProperty(section)
  }
  for (const path of ["/users", "/activity", "/checklists", "/leave-balances"])
    expect((await send(itPerson, "GET", path)).status).toBe(403)
  const add = (list: string) =>
    send(itPerson, "POST", `/lists/${list}`, { name: "Sample entry" })
  expect((await add("departments")).status).toBe(403)
  expect((await add("equipmentTypes")).status).toBe(201)
})

it("is closed to everyone else", async () => {
  const id = idOf(await add())
  for (const person of others) {
    const answers = [
      await send(person, "GET", "/equipment"),
      await send(person, "GET", `/equipment/${id}`),
      await send(person, "POST", "/equipment", {
        name: "Other",
        typeId: await typeCalled("Laptop"),
        tag: null,
        serialNumber: null,
        note: null,
      }),
      await send(person, "PATCH", `/equipment/${id}`, { name: "Other" }),
      await send(person, "POST", `/equipment/${id}/give`, {
        person: "NZ-0002",
        date: today,
      }),
      await send(person, "POST", `/equipment/${id}/return`, {
        date: today,
        note: null,
      }),
    ]
    expect(answers.map(({ status }) => status)).toEqual(answers.map(() => 403))
  }
})

it("keeps the history as it moves from one person to the next", async () => {
  const id = idOf(await add({ tag: "IT-014", note: " " }))
  expect(await read(id)).toMatchObject({
    status: "available",
    type: "Laptop",
    note: null,
    holder: null,
    history: [],
  })

  expect((await give(id, "NZ-0003", daysAgo(20))).status).toBe(204)
  expect((await give(id, "NZ-0002")).status).toBe(409)
  expect((await takeBack(id, daysAgo(21))).status).toBe(422)
  expect((await takeBack(id, addDays(today, 1))).status).toBe(422)
  expect((await takeBack(id, daysAgo(10), "No charger")).status).toBe(204)
  expect((await takeBack(id)).status).toBe(409)

  // Not before it came back.
  expect((await give(id, "NZ-0002", daysAgo(11))).status).toBe(422)
  expect((await give(id, "NZ-0002", daysAgo(10))).status).toBe(204)
  const { status, holder, history } = await read(id)
  expect(status).toBe("given")
  expect(holder?.code).toBe("NZ-0002")
  expect(
    history.map(({ person, givenOn, returnedOn, note }) => [
      person.code,
      givenOn,
      returnedOn,
      note,
    ])
  ).toEqual([
    ["NZ-0002", daysAgo(10), null, null],
    ["NZ-0003", daysAgo(20), daysAgo(10), "No charger"],
  ])
})

it("refuses people who left, and HR's own equipment", async () => {
  const id = idOf(await add())
  expect((await give(id, "NZ-0007")).status).toBe(422)
  expect((await give(id, "NZ-0404")).status).toBe(422)
  expect((await give(id, "NZ-0001")).status).toBe(403)
  expect((await give(id, "NZ-0002", addDays(today, 1))).status).toBe(422)
})

it("switches equipment off only when nobody has it", async () => {
  const id = idOf(await add())
  await give(id, "NZ-0002")
  const off = { active: false }
  expect(await send(hr, "PATCH", `/equipment/${id}`, off)).toEqual({
    status: 422,
    body: { error: "invalid", fields: ["active"] },
  })
  await takeBack(id)
  expect((await send(hr, "PATCH", `/equipment/${id}`, off)).status).toBe(204)
  expect((await read(id)).status).toBe("retired")
  expect((await give(id, "NZ-0002")).status).toBe(409)
})

it("refuses a sticker number twice and an unknown type", async () => {
  expect(await add({ tag: "it-014" })).toEqual({
    status: 409,
    body: { error: "number_taken", fields: ["tag"] },
  })
  const unknown = "00000000-0000-4000-8000-000000000000"
  expect(await add({ typeId: unknown })).toEqual({
    status: 422,
    body: { error: "invalid", fields: ["typeId"] },
  })
  expect((await send(hr, "GET", `/equipment/${unknown}`)).status).toBe(404)
  // Several without a number are fine.
  const all = (await send(hr, "GET", "/equipment")).body as EquipmentSummary[]
  expect(all.filter(({ tag }) => tag === null).length).toBeGreaterThan(1)
})

it("shows on the record to the person, their manager and HR", async () => {
  const id = idOf(await add({ name: "Sample Phone" }))
  await give(id, "NZ-0003")
  const seen = async (person: number) =>
    ((await send(person, "GET", "/employees/NZ-0003")).body as EmployeeRecord)
      .equipment
  for (const person of [hr, 3, 5]) {
    expect(await seen(person)).toMatchObject([
      { id, name: "Sample Phone", type: "Laptop", givenOn: today },
    ])
  }
  expect(await seen(2)).toBeUndefined()
})

it("shows on the checklist of someone who leaves", async () => {
  const start = async (kind: string) => {
    const checklist = { person: "NZ-0003", kind, date: today }
    const id = idOf(await send(hr, "POST", "/checklists", checklist))
    const { body } = await send(hr, "GET", `/checklists/${id}`)
    return (body as Checklist).equipment.map(({ name }) => name)
  }
  expect(await start("leaving")).toEqual(["Sample Phone"])
  expect(await start("joining")).toEqual([])
})
