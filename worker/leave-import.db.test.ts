import { asc, eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it } from "vitest"

import { addSampleData, sampleSignIn } from "../db/sample-data"
import { activityLog } from "../db/schema"
import { freshDatabase } from "../db/test-database"
import { findActor } from "./actor"
import { getEmployeeLeave } from "./leave"
import { exportBalances, getBalanceSheet, importBalances } from "./leave-import"
import { Refusal } from "./refusal"

const { db, close } = await freshDatabase()
afterAll(close)
beforeAll(() => addSampleData(db))

const hr = 1
const today = "2027-01-10"
const actor = async (person: number) =>
  (await findActor(db, sampleSignIn(person), today))!
const sheet = async () => getBalanceSheet(db, await actor(hr), today)
const send = async (people: unknown[], save = true, person = hr) =>
  importBalances(db, await actor(person), today, { people, save })
const typeNamed = async (name: string) =>
  (await sheet()).types.find((type) => type.name === name)!.id

it("lists everyone who works here, with the types that have a balance", async () => {
  const { types, people } = await sheet()
  expect(types.map(({ name }) => name)).toEqual([
    "Casual leave",
    "Sick leave",
    "Annual leave",
  ])
  // Number 7 has left.
  expect(people.map(({ number }) => number)).toEqual([1, 2, 3, 4, 5, 6, 8])
  expect(people[1].left[types[0].id]).toBe(10)
  expect(people[1].department).toBe("Accounts")
})

it("shows managers only the people who report to them", async () => {
  const { people } = await getBalanceSheet(db, await actor(5), today)
  expect(people.map(({ number }) => number)).toEqual([3, 6])
})

it("is closed to people without a team", async () => {
  for (const person of [2, 3, 6]) {
    const other = await actor(person)
    await expect(getBalanceSheet(db, other, today)).rejects.toThrow(Refusal)
  }
})

it("lets only HR import", async () => {
  for (const person of [2, 3, 5, 6]) {
    await expect(send([{ number: 2, left: {} }], true, person)).rejects.toThrow(
      Refusal
    )
  }
})

it("saves only the differences, and only when asked", async () => {
  const casual = await typeNamed("Casual leave")
  const annual = await typeNamed("Annual leave")
  const people = [
    { number: 2, left: { [casual]: 6.5, [annual]: 31 } },
    { number: 4, left: { [casual]: 10 } },
  ]
  expect(await send(people, false)).toEqual({
    problems: [],
    changes: 2,
    saved: false,
  })
  expect((await sheet()).people[1].left[casual]).toBe(10)

  expect((await send(people)).saved).toBe(true)
  expect((await sheet()).people[1].left).toMatchObject({
    [casual]: 6.5,
    [annual]: 31,
  })
  const { history } = await getEmployeeLeave({
    db,
    actor: await actor(2),
    code: "NZ-0002",
    today,
  })
  expect(
    history.find(({ typeName }) => typeName === "Casual leave")
  ).toMatchObject({
    kind: "corrected",
    days: -3.5,
    note: "Balance from Excel",
  })
  expect(await send(people)).toMatchObject({ changes: 0, saved: false })
})

it("names every problem, and then saves nothing", async () => {
  const casual = await typeNamed("Casual leave")
  const before = await sheet()
  expect(
    await send([
      { number: 5, left: { [casual]: 3 } },
      { number: 5, left: { [casual]: 4 } },
      { number: 99, left: {} },
      { number: 7, left: {} },
      { number: 6, left: { [casual]: "many" } },
      { number: 3, left: { [casual]: 1.2 } },
      { number: hr, left: { [casual]: 50 } },
    ])
  ).toEqual({
    problems: [
      { row: 1, field: "number", code: "repeated" },
      { row: 2, field: "number", code: "unknown" },
      { row: 3, field: "number", code: "unknown" },
      { row: 4, field: casual, code: "invalid" },
      { row: 5, field: casual, code: "invalid" },
      { row: 6, field: casual, code: "own" },
    ],
    changes: 1,
    saved: false,
  })
  expect(await sheet()).toEqual(before)
})

it("exports the people that were asked for, only for HR, and logs it", async () => {
  const save = async (person: number, numbers: number[] | null) =>
    exportBalances(db, await actor(person), today, { numbers })
  // 5 manages a team, and sees its balances without a file.
  for (const person of [2, 5]) {
    await expect(save(person, null)).rejects.toThrow(Refusal)
  }
  expect((await save(hr, null)).people).toHaveLength(7)
  // 7 has left.
  const { people } = await save(hr, [2, 7])
  expect(people.map(({ number }) => number)).toEqual([2])

  const logged = await db
    .select({ details: activityLog.details })
    .from(activityLog)
    .where(eq(activityLog.action, "leave.exported"))
    .orderBy(asc(activityLog.id))
  expect(logged.map(({ details }) => details)).toEqual([
    { count: 7 },
    { count: 1 },
  ])
})
