import { eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it } from "vitest"

import {
  addSampleData,
  giveRole,
  sampleSignIn,
  noAuth,
  testIdentify,
} from "../db/sample-data"
import { userRoles } from "../db/schema"
import { freshDatabase } from "../db/test-database"
import type { EmployeeRecord } from "../shared/employees"
import type { EquipmentDetails, EquipmentSummary } from "../shared/equipment"
import { addDays } from "../shared/leave-days"
import type { Home } from "../shared/home"
import type { Lists } from "../shared/lists"
import type { ProjectDetails } from "../shared/projects"
import type { Templates } from "../shared/templates"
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
const noDetails = {
  tag: null,
  serialNumber: null,
  note: null,
  location: null,
  shared: false,
  purchasedOn: null,
  price: null,
  supplier: null,
  warrantyEndsOn: null,
}
const add = async (changes: Record<string, unknown> = {}) =>
  send(hr, "POST", "/equipment", {
    name: "Sample Book 14",
    typeId: await typeCalled("Laptop"),
    ...noDetails,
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
  const giving = { person: "NG-0002", date: today }
  const giveAs = (person: number) =>
    send(person, "POST", `/equipment/${id}/give`, giving)
  expect((await giveAs(admin)).status).toBe(403)
  expect((await giveAs(itPerson)).status).toBe(204)
})

it("gives IT no other access than anyone else", async () => {
  const { body } = await send(itPerson, "GET", "/employees/NG-0003")
  expect(body).toMatchObject({ relation: "other" })
  for (const section of ["equipment", "personal", "leave", "officialIds"]) {
    expect(body).not.toHaveProperty(section)
  }
  for (const path of ["/users", "/activity", "/leave-balances"])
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
        ...noDetails,
      }),
      await send(person, "PATCH", `/equipment/${id}`, { name: "Other" }),
      await send(person, "POST", `/equipment/${id}/give`, {
        person: "NG-0002",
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

  expect((await give(id, "NG-0003", daysAgo(20))).status).toBe(204)
  expect((await give(id, "NG-0002")).status).toBe(409)
  expect((await takeBack(id, daysAgo(21))).status).toBe(422)
  expect((await takeBack(id, addDays(today, 1))).status).toBe(422)
  expect((await takeBack(id, daysAgo(10), "No charger")).status).toBe(204)
  expect((await takeBack(id)).status).toBe(409)

  // Not before it came back.
  expect((await give(id, "NG-0002", daysAgo(11))).status).toBe(422)
  expect((await give(id, "NG-0002", daysAgo(10))).status).toBe(204)
  const { status, holder, history } = await read(id)
  expect(status).toBe("given")
  expect(holder?.code).toBe("NG-0002")
  expect(
    history.map(({ person, givenOn, returnedOn, note }) => [
      person.code,
      givenOn,
      returnedOn,
      note,
    ])
  ).toEqual([
    ["NG-0002", daysAgo(10), null, null],
    ["NG-0003", daysAgo(20), daysAgo(10), "No charger"],
  ])
})

it("refuses people who left, and HR's own equipment", async () => {
  const id = idOf(await add())
  expect((await give(id, "NG-0007")).status).toBe(422)
  expect((await give(id, "NG-0404")).status).toBe(422)
  expect((await give(id, "NG-0001")).status).toBe(403)
  expect((await give(id, "NG-0002", addDays(today, 1))).status).toBe(422)
})

const change = (id: string, changes: Record<string, unknown>, person = hr) =>
  send(person, "PATCH", `/equipment/${id}`, changes)
const repair = (changes: Record<string, unknown> = {}) => ({
  problem: "The screen flickers",
  repairer: null,
  startedOn: daysAgo(5),
  endedOn: null,
  work: null,
  cost: null,
  ...changes,
})

it("retires or sells only what nobody has", async () => {
  const id = idOf(await add())
  await give(id, "NG-0002")
  for (const state of ["retired", "sold"]) {
    expect(await change(id, { state })).toEqual({
      status: 422,
      body: { error: "invalid", fields: ["state"] },
    })
  }
  await takeBack(id)
  for (const state of ["retired", "sold"]) {
    expect((await change(id, { state })).status).toBe(204)
    expect((await read(id)).status).toBe(state)
    expect((await give(id, "NG-0002")).status).toBe(409)
  }
  expect((await change(id, { state: "in_use" })).status).toBe(204)
  expect((await give(id, "NG-0002")).status).toBe(204)
})

it("keeps who had it when it is lost", async () => {
  const id = idOf(await add())
  await give(id, "NG-0004", daysAgo(3))
  // Nobody ends what they have themselves.
  expect((await change(id, { state: "lost" }, itPerson)).status).toBe(403)
  expect((await change(id, { state: "lost" })).status).toBe(204)
  expect(await read(id)).toMatchObject({
    status: "lost",
    holder: null,
    history: [{ person: { code: "NG-0004" }, returnedOn: today, note: "Lost" }],
  })
})

it("never gives shared things to one person", async () => {
  const id = idOf(
    await add({ name: "Sample printer", shared: true, location: "2nd floor" })
  )
  expect(await read(id)).toMatchObject({
    status: "shared",
    location: "2nd floor",
  })
  expect((await give(id, "NG-0002")).status).toBe(409)
  await change(id, { shared: false })
  expect((await give(id, "NG-0002")).status).toBe(204)
  expect((await change(id, { shared: true })).status).toBe(422)
})

it("keeps repairs with their costs, one at a time", async () => {
  const id = idOf(await add())
  const path = `/equipment/${id}/repairs`
  const save = (changes?: Record<string, unknown>, person = itPerson) =>
    send(person, "POST", path, repair(changes))
  for (const person of [admin, ...others]) {
    expect((await save({}, person)).status).toBe(403)
  }
  await give(id, "NG-0002", daysAgo(9))
  expect((await save()).status).toBe(204)
  expect(await save()).toMatchObject({ body: { error: "already_pending" } })
  // It stays with whoever has it.
  const going = await read(id)
  expect(going).toMatchObject({
    status: "repair",
    holder: { code: "NG-0002" },
    repairs: [{ endedOn: null }],
  })
  expect((await change(id, { state: "lost" })).status).toBe(422)

  const finish = (changes: Record<string, unknown>) =>
    send(itPerson, "PUT", `${path}/${going.repairs[0].id}`, repair(changes))
  expect((await finish({ endedOn: daysAgo(6) })).status).toBe(422)
  expect((await finish({ endedOn: addDays(today, 1) })).status).toBe(422)
  expect((await finish({ endedOn: today, cost: -1 })).status).toBe(422)
  const done = { endedOn: today, work: "New screen", cost: 4500 }
  expect((await finish(done)).status).toBe(204)
  expect(await read(id)).toMatchObject({ status: "given", repairs: [done] })

  // Another thing's repair can't be reached through this one.
  const other = idOf(await add())
  const wrong = `/equipment/${other}/repairs/${going.repairs[0].id}`
  expect((await send(hr, "PUT", wrong, repair())).status).toBe(404)
  // While it is in repair, nobody gets it.
  await send(hr, "POST", `/equipment/${other}/repairs`, repair())
  expect((await give(other, "NG-0002")).status).toBe(409)
})

it("tells IT about warranties that end soon, and HR without IT", async () => {
  const warranty = async (person: number) =>
    ((await send(person, "GET", "/home")).body as Home).endingWarranties?.map(
      ({ name }) => name
    )
  await add({ name: "Ends today", warrantyEndsOn: today })
  await add({ name: "Ends in 30 days", warrantyEndsOn: addDays(today, 30) })
  await add({ name: "Ends in 31 days", warrantyEndsOn: addDays(today, 31) })
  await add({ name: "Ended", warrantyEndsOn: daysAgo(1) })
  const sold = idOf(await add({ name: "Sold", warrantyEndsOn: today }))
  await change(sold, { state: "sold" })

  expect(await warranty(itPerson)).toEqual(["Ends today", "Ends in 30 days"])
  for (const person of [hr, admin, ...others]) {
    expect(await warranty(person)).toBeUndefined()
  }
  const isIt = eq(userRoles.role, "it")
  const [role] = await db.delete(userRoles).where(isIt).returning()
  expect(await warranty(hr)).toHaveLength(2)
  expect(await warranty(admin)).toBeUndefined()
  await db.insert(userRoles).values(role)
})

it("shows prices only to those who see all equipment", async () => {
  const id = idOf(await add({ name: "Priced", price: 85000 }))
  await give(id, "NG-0003")
  expect((await read(id)).price).toBe(85000)
  for (const person of [3, 5]) {
    const { body } = await send(person, "GET", "/employees/NG-0003")
    expect(JSON.stringify(body)).toContain("Priced")
    expect(JSON.stringify(body)).not.toContain("85000")
  }
  await takeBack(id)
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
  await give(id, "NG-0003")
  const seen = async (person: number) =>
    ((await send(person, "GET", "/employees/NG-0003")).body as EmployeeRecord)
      .equipment
  for (const person of [hr, 3, 5]) {
    expect(await seen(person)).toMatchObject([
      { id, name: "Sample Phone", type: "Laptop", givenOn: today },
    ])
  }
  expect(await seen(2)).toBeUndefined()
})

it("shows in the project of someone who leaves", async () => {
  const start = async (kind: string) => {
    const { body } = await send(hr, "GET", "/templates")
    const template = (body as Templates).all.find((one) => one.kind === kind)!
    const id = idOf(
      await send(hr, "POST", `/templates/${template.id}/start`, {
        name: "Leaving",
        person: "NG-0003",
        date: today,
        members: [],
        isOpen: false,
      })
    )
    const project = (await send(hr, "GET", `/projects/${id}`))
      .body as ProjectDetails
    return project.about?.equipment.map(({ name }) => name)
  }
  expect(await start("leaving")).toEqual(["Sample Phone"])
  expect(await start("joining")).toEqual([])
})
