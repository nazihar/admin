import { eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it } from "vitest"

import { addSampleData, sampleSignIn } from "../db/sample-data"
import { activityLog, holidays } from "../db/schema"
import { freshDatabase } from "../db/test-database"
import { findActor } from "./actor"
import { importHolidays } from "./holiday-import"
import { Refusal } from "./refusal"

const { db, close } = await freshDatabase()
afterAll(close)
beforeAll(() => addSampleData(db))

const hr = 1
const send = async (list: unknown[], save = true, person = hr) =>
  importHolidays(
    db,
    (await findActor(db, sampleSignIn(person), "2026-12-29"))!,
    { holidays: list, save }
  )
const festival = {
  name: "Sample festival",
  startsOn: "2041-03-03",
  endsOn: "2041-03-05",
}
const oneDay = { name: "Sample day", startsOn: "2041-03-26" }

it("is for HR only", async () => {
  for (const person of [2, 5, 6]) {
    await expect(send([oneDay], true, person)).rejects.toThrow(Refusal)
  }
})

it("adds every day of all holidays, and only when asked", async () => {
  const before = await db.$count(holidays)
  expect(await send([festival, oneDay], false)).toEqual({
    problems: [],
    added: false,
  })
  expect(await db.$count(holidays)).toBe(before)
  expect((await send([festival, oneDay])).added).toBe(true)
  expect(await db.$count(holidays)).toBe(before + 4)
  const logged = await db
    .select({ details: activityLog.details })
    .from(activityLog)
    .where(eq(activityLog.action, "holiday.added"))
  expect(logged.map(({ details }) => details)).toContainEqual({
    field: "Sample day",
    startsOn: "2041-03-26",
    endsOn: "2041-03-26",
  })
})

it("names what is wrong and adds nothing", async () => {
  const before = await db.$count(holidays)
  const { problems, added } = await send([
    { name: "Again", startsOn: "2041-03-01", endsOn: "2041-03-03" },
    { name: "New", startsOn: "2041-04-01", endsOn: "2041-04-02" },
    { name: "Same day", startsOn: "2041-04-02" },
    { name: "Backwards", startsOn: "2041-05-02", endsOn: "2041-05-01" },
    { name: "Too long", startsOn: "2041-05-01", endsOn: "2041-05-15" },
    { startsOn: "soon" },
    { name: "No day" },
    { name: "Not a date", startsOn: "soon", endsOn: "2041-05-15" },
  ])
  expect(added).toBe(false)
  expect(problems).toEqual([
    { row: 0, field: "startsOn", code: "taken" },
    { row: 2, field: "startsOn", code: "repeated" },
    { row: 3, field: "endsOn", code: "invalid" },
    { row: 4, field: "endsOn", code: "invalid" },
    { row: 5, field: "name", code: "invalid" },
    { row: 5, field: "startsOn", code: "invalid" },
    { row: 6, field: "startsOn", code: "invalid" },
    { row: 7, field: "startsOn", code: "invalid" },
  ])
  expect(await db.$count(holidays)).toBe(before)
})
