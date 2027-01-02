import { and, eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it } from "vitest"

import { addSampleData, giveRole, sampleSignIn } from "../db/sample-data"
import { activityLog, equipment, news } from "../db/schema"
import { freshDatabase } from "../db/test-database"
import { officeToday } from "../shared/today"
import { findActor } from "./actor"
import { exportEquipment, importEquipment } from "./equipment-file"
import { getEquipment, getHeldEquipment, listEquipment } from "./equipment"
import { getLists } from "./lists"
import { Refusal } from "./refusal"

const { db, close } = await freshDatabase()
afterAll(close)
beforeAll(async () => {
  await addSampleData(db)
  await giveRole(db, itPerson, "it")
})

const hr = 1
const itPerson = 4
const admin = 6
const today = officeToday()
const context = async (person: number) => ({
  db,
  today,
  actor: (await findActor(db, sampleSignIn(person), today))!,
})
const send = async (things: unknown[], save = true, person = itPerson) =>
  importEquipment(await context(person), { equipment: things, save })
const laptop = { name: "Sample laptop", type: "Laptop" }

it("lets only IT and HR import, and nobody else export but admins", async () => {
  for (const person of [2, 3, 5, admin]) {
    await expect(send([laptop], false, person)).rejects.toThrow(Refusal)
  }
  for (const person of [2, 3, 5]) {
    await expect(
      exportEquipment(await context(person), { ids: null })
    ).rejects.toThrow(Refusal)
  }
  expect((await send([laptop], false, hr)).problems).toEqual([])
  expect(await exportEquipment(await context(admin), { ids: [] })).toEqual([])
})

it("adds everything with new types, and gives it to people", async () => {
  const things = [
    {
      ...laptop,
      type: "Drone",
      tag: "D-1",
      serialNumber: "S-1",
      price: 85000,
      holderNumber: 3,
      givenOn: "2026-01-05",
    },
    { ...laptop, name: "Second drone", type: "drone", holderNumber: 3 },
    { ...laptop, name: "Office drone", type: "Drone", shared: "yes" },
  ]
  const before = (await listEquipment(await context(hr))).length
  expect(await send(things, false)).toEqual({
    problems: [],
    newTypes: ["Drone"],
    added: false,
  })
  expect(await listEquipment(await context(hr))).toHaveLength(before)

  expect((await send(things)).added).toBe(true)
  const { equipmentTypes } = await getLists(db, (await context(hr)).actor)
  expect(
    equipmentTypes.filter(({ name }) => name.toLowerCase() === "drone")
  ).toHaveLength(1)

  const all = await exportEquipment(await context(admin), { ids: null })
  expect(all).toHaveLength(before + 3)
  const drones = all.filter(({ type }) => type === "Drone")
  expect(drones.find(({ tag }) => tag === "D-1")).toMatchObject({
    price: 85000,
    holder: { code: "NG-0003" },
    givenOn: "2026-01-05",
    status: "given",
  })
  expect(drones.find(({ name }) => name === "Second drone")?.givenOn).toBe(
    today
  )
  expect(drones.find(({ name }) => name === "Office drone")?.status).toBe(
    "shared"
  )

  const { employeeId } = (await context(3)).actor
  const held = await getHeldEquipment(db, employeeId!)
  expect(held.map(({ name }) => name)).toEqual(
    expect.arrayContaining(["Sample laptop", "Second drone"])
  )
  // One piece of news for both.
  const told = await db
    .select({ detail: news.detail })
    .from(news)
    .where(
      and(
        eq(news.kind, "equipment_recorded"),
        eq(news.detail, "Sample laptop, Second drone")
      )
    )
  expect(told).toHaveLength(1)
  const { history } = await getEquipment(await context(hr), drones[0].id)
  expect(history.length).toBeLessThanOrEqual(1)
})

it("names what is wrong and adds nothing", async () => {
  const before = await db.$count(equipment)
  const { problems, added } = await send([
    { ...laptop, tag: "d-1" },
    { ...laptop, serialNumber: "s-1" },
    { ...laptop, tag: "D-2" },
    { ...laptop, tag: "d-2" },
    { name: "", type: "Laptop", price: "a lot" },
    { ...laptop, holderNumber: 777 },
    // 7 has left.
    { ...laptop, holderNumber: 7 },
    { ...laptop, holderNumber: itPerson },
    { ...laptop, holderNumber: 3, shared: "yes" },
    { ...laptop, holderNumber: 3, givenOn: "2099-01-01" },
    laptop,
  ])
  expect(added).toBe(false)
  expect(problems).toEqual([
    { row: 0, field: "tag", code: "taken" },
    { row: 1, field: "serialNumber", code: "taken" },
    { row: 3, field: "tag", code: "repeated" },
    { row: 4, field: "name", code: "invalid" },
    { row: 4, field: "price", code: "invalid" },
    { row: 5, field: "holderNumber", code: "unknown" },
    { row: 6, field: "holderNumber", code: "unknown" },
    { row: 7, field: "holderNumber", code: "own" },
    { row: 8, field: "shared", code: "invalid" },
    { row: 9, field: "givenOn", code: "invalid" },
  ])
  expect(await db.$count(equipment)).toBe(before)
})

it("exports only what was asked for, and logs it", async () => {
  const [{ id }] = await listEquipment(await context(hr))
  const some = await exportEquipment(await context(hr), { ids: [id] })
  expect(some.map((one) => one.id)).toEqual([id])
  const logged = await db
    .select({ details: activityLog.details })
    .from(activityLog)
    .where(eq(activityLog.action, "equipment.exported"))
  expect(logged.map(({ details }) => details)).toContainEqual({ count: 1 })
})
