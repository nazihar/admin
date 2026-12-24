import { asc, eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it } from "vitest"

import { addSampleData, sampleSignIn } from "../db/sample-data"
import { employees, punches } from "../db/schema"
import { freshDatabase } from "../db/test-database"
import { findActor } from "./actor"
import { saveAttendanceSetup } from "./attendance-settings"
import { addPunches, getUnknownNumbers } from "./punches"
import { Refusal } from "./refusal"

const { db, close } = await freshDatabase()
afterAll(close)
beforeAll(() => addSampleData(db))

const hr = 1
const today = "2026-07-10"
const actor = async (person: number) =>
  (await findActor(db, sampleSignIn(person), today))!
const add = async (list: [string, string][], person = hr) =>
  addPunches(db, await actor(person), { punches: list })
const unknown = async (person = hr) =>
  getUnknownNumbers(db, await actor(person), today)
const setNumber = async (
  code: string,
  deviceNumber: string | null,
  keepPunches?: boolean
) =>
  saveAttendanceSetup(
    { db, actor: await actor(hr), code, today },
    { deviceNumber, keepPunches }
  )
const punchesOf = async (code: string) =>
  (
    await db
      .select({ at: punches.punchedAt })
      .from(punches)
      .innerJoin(employees, eq(employees.id, punches.employeeId))
      .where(eq(employees.code, code))
      .orderBy(asc(punches.punchedAt))
  ).map(({ at }) => at.toISOString())

it("saves each punch once, in the office's time", async () => {
  await setNumber("NZ-0002", "2")
  const list: [string, string][] = [
    ["2", "2026-03-01 09:01:30"],
    ["002", "2026-03-01 18:00:00"],
    // From before this person joined.
    ["2", "2025-12-01 09:00:00"],
    ["77", "2026-03-01 09:00:00"],
  ]
  expect(await add(list)).toEqual({ added: 4 })
  expect(await add([...list, ["2", "2026-03-02 09:00:00"]])).toEqual({
    added: 1,
  })
  expect(await punchesOf("NZ-0002")).toEqual([
    "2026-03-01T03:01:30.000Z",
    "2026-03-01T12:00:00.000Z",
    "2026-03-02T03:00:00.000Z",
  ])
})

it("refuses anyone but HR, and times that don't exist", async () => {
  for (const person of [2, 3, 5, 6]) {
    await expect(add([["1", "2026-03-01 09:00:00"]], person)).rejects.toThrow(
      Refusal
    )
    await expect(unknown(person)).rejects.toThrow(Refusal)
  }
  for (const at of ["2026-02-31 09:00:00", "2026-03-01 25:00:00", "soon"]) {
    await expect(add([["1", at]])).rejects.toThrow(Refusal)
  }
})

it("lists numbers that nobody has, until HR gives them to someone", async () => {
  const { numbers, people } = await unknown()
  expect(numbers).toEqual([
    { deviceNumber: "77", punches: 1, lastOn: "2026-03-01" },
  ])
  // Not HR's own, not number 2 who has one, and not number 7 who left.
  expect(people.map(({ code }) => code)).toEqual([
    "NZ-0003",
    "NZ-0004",
    "NZ-0005",
    "NZ-0006",
    "NZ-0008",
  ])

  await setNumber("NZ-0003", "77")
  expect(await punchesOf("NZ-0003")).toHaveLength(1)
  expect((await unknown()).numbers).toEqual([])
})

it("keeps the punches when a number changes, unless it was a mistake", async () => {
  await setNumber("NZ-0003", "78", false)
  expect(await punchesOf("NZ-0003")).toEqual([])
  await setNumber("NZ-0004", "77")
  expect(await punchesOf("NZ-0004")).toHaveLength(1)

  // The number goes to someone new, and the past stays with the first person.
  await setNumber("NZ-0004", null)
  await setNumber("NZ-0005", "77")
  await add([["77", "2026-03-05 09:00:00"]])
  expect(await punchesOf("NZ-0004")).toHaveLength(1)
  expect(await punchesOf("NZ-0005")).toHaveLength(1)
})
