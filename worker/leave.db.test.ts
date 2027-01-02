import { and, eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it } from "vitest"

import { addSampleData, sampleSignIn } from "../db/sample-data"
import {
  employees,
  leaveEntries,
  leaveTypes,
  officeSettings,
  statusHistory,
} from "../db/schema"
import { freshDatabase } from "../db/test-database"
import { findActor } from "./actor"
import { correctBalance, getEmployeeLeave } from "./leave"
import { editPart } from "./editing"
import { changeLeaveType } from "./leave-settings"
import { Refusal } from "./refusal"

const { db, close } = await freshDatabase()
afterAll(close)

const hr = 1
const teamMember = 3
const manager = 5
const thisYear = new Date().getFullYear()

const open = async (person: number, today: string, code = "NG-0003") => {
  const actor = await findActor(db, sampleSignIn(person), today)
  return { db, actor: actor!, code, today }
}
const leaveOn = async (today: string, person = hr) =>
  getEmployeeLeave(await open(person, today))
const leftOn = async (today: string) =>
  Object.fromEntries(
    (await leaveOn(today)).balances.map(({ type, left }) => [type.name, left])
  )
const typeId = async (name: string) =>
  (await db.select().from(leaveTypes).where(eq(leaveTypes.name, name)))[0].id
const correct = async (
  name: string,
  left: number,
  person = hr,
  code = "NG-0003"
) =>
  correctBalance(await open(person, "2028-03-01", code), {
    typeId: await typeId(name),
    left,
    note: "Sample reason",
  }).then(
    () => "saved",
    (error: unknown) => {
      if (error instanceof Refusal) return error.code
      throw error
    }
  )

beforeAll(async () => {
  await addSampleData(db)
  // The sample people joined on 4 January 2026.
  await db.update(officeSettings).set({ leaveStartsOn: "2026-06-01" })
})

it("gives yearly days at once, and earned days after one year", async () => {
  expect(await leftOn("2026-07-01")).toEqual({
    "Casual leave": 10,
    "Sick leave": 14,
    "Annual leave": 0,
    "Maternity leave": null,
    "Leave without pay": null,
  })
  // 261 days without Fridays and Saturdays, divided by 18.
  expect(await leftOn("2027-01-04")).toMatchObject({
    "Casual leave": 10,
    "Annual leave": 14.5,
  })
})

it("gives the days once, however often someone looks", async () => {
  await Promise.all([leaveOn("2027-02-01"), leaveOn("2027-02-01")])
  expect((await leftOn("2027-02-01"))["Annual leave"]).toBe(14.5)
})

it("keeps earned days, but not yearly ones, up to the limit", async () => {
  expect(await leftOn("2028-02-01")).toMatchObject({
    "Casual leave": 10,
    "Annual leave": 29,
  })
  expect((await leftOn("2031-02-01"))["Annual leave"]).toBe(60)
})

it("does not give days from before the start date", async () => {
  const [person] = await db
    .update(employees)
    .set({ joiningDate: "2015-08-01" })
    .where(eq(employees.code, "NG-0004"))
    .returning()
  await getEmployeeLeave(await open(hr, "2026-09-01", "NG-0004"))
  const grants = await db
    .select({ days: leaveEntries.days })
    .from(leaveEntries)
    .where(
      and(
        eq(leaveEntries.employeeId, person.id),
        eq(leaveEntries.typeId, await typeId("Annual leave"))
      )
    )
  expect(grants).toHaveLength(1)
})

it("lets the person and their manager look, and nobody else", async () => {
  for (const person of [teamMember, manager]) {
    expect((await leaveOn("2028-03-01", person)).canCorrect).toBe(false)
  }
  for (const person of [2, 6]) {
    await expect(leaveOn("2028-03-01", person)).rejects.toThrow(Refusal)
  }
})

it("lets only HR correct a balance, and never their own", async () => {
  expect(await correct("Casual leave", 6.5)).toBe("saved")
  const { balances, history } = await leaveOn("2028-03-01")
  const [casual] = balances
  expect(casual.left).toBe(6.5)
  const corrected = {
    typeName: "Casual leave",
    kind: "corrected",
    days: -3.5,
    note: "Sample reason",
  }
  expect(history[0]).toMatchObject(corrected)
  // It is still in the history once the balance starts again.
  const later = await leaveOn("2029-03-01")
  expect(later.balances[0].left).toBe(10)
  expect(later.history).toContainEqual(expect.objectContaining(corrected))

  expect(await correct("Casual leave", 6.5)).toBe("nothing_changed")
  expect(await correct("Maternity leave", 5)).toBe("invalid")
  for (const person of [teamMember, manager, 6]) {
    expect(await correct("Casual leave", 50, person)).toBe("not_allowed")
  }
  expect(await correct("Casual leave", 50, hr, "NG-0001")).toBe("not_allowed")
})

it("gives everyone the difference when a yearly type changes", async () => {
  const { actor } = await open(hr, `${thisYear}-12-31`)
  const before = await leftOn(`${thisYear}-12-31`)
  await changeLeaveType(db, actor, await typeId("Sick leave"), {
    daysPerYear: 16,
  })
  expect((await leftOn(`${thisYear}-12-31`))["Sick leave"]).toBe(
    before["Sick leave"]! + 2
  )
})

it("gives new people casual leave for the months left, and full sick leave", async () => {
  const code = "NG-0002"
  const join = async (joiningDate: string) =>
    editPart(await open(hr, `${thisYear}-12-31`, code), "work", { joiningDate })
  const left = async (year = thisYear) => {
    const { balances } = await getEmployeeLeave(
      await open(hr, `${year}-12-31`, code)
    )
    return Object.fromEntries(
      balances.map(({ type, left }) => [type.name, left])
    )
  }
  const sick = 16
  const changeCasual = async (change: object) => {
    const { actor } = await open(hr, `${thisYear}-12-31`)
    await changeLeaveType(db, actor, await typeId("Casual leave"), change)
  }

  await db.update(officeSettings).set({ leaveStartsOn: `${thisYear}-01-01` })
  // The status of July would be before the joining date.
  await db
    .delete(statusHistory)
    .where(eq(statusHistory.effectiveFrom, "2026-07-01"))
  await join(`${thisYear}-10-15`)
  expect(await left()).toMatchObject({
    "Casual leave": 2.5,
    "Sick leave": sick,
  })
  expect(await left(thisYear + 1)).toMatchObject({ "Casual leave": 10 })

  // Days that were already given follow a corrected date and a changed type.
  await join(`${thisYear}-12-28`)
  expect(await left()).toMatchObject({ "Casual leave": 1, "Sick leave": sick })
  await changeCasual({ daysPerYear: 24 })
  expect((await left())["Casual leave"]).toBe(2)
  await changeCasual({ partFirstYear: false })
  expect((await left())["Casual leave"]).toBe(24)
  await changeCasual({ daysPerYear: 10, partFirstYear: true })
  expect((await left())["Casual leave"]).toBe(1)

  // A balance that HR set by hand stays when the date is corrected.
  await correctBalance(await open(hr, `${thisYear}-12-31`, code), {
    typeId: await typeId("Casual leave"),
    left: 3,
    note: "Balance from Excel",
  })
  await join(`${thisYear}-01-31`)
  expect((await left())["Casual leave"]).toBe(3)
})
