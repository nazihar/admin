import { eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it } from "vitest"

import { addSampleData, sampleSignIn } from "../db/sample-data"
import { holidays, leaveTypes, officeSettings } from "../db/schema"
import { freshDatabase } from "../db/test-database"
import { findActor } from "./actor"
import {
  getAttendanceMonth,
  getAttendanceReport,
  getAttendanceTeam,
} from "./attendance"
import { addShift, saveAttendanceSetup } from "./attendance-settings"
import { decideLeave, requestLeave } from "./leave-requests"
import { addPunches } from "./punches"
import { Refusal } from "./refusal"

const { db, close } = await freshDatabase()
afterAll(close)

const hr = 1
const lead = 5
// A Tuesday. Friday and Saturday are the weekend.
const today = "2026-03-10"
const actor = async (person: number, on = today) =>
  (await findActor(db, sampleSignIn(person), on))!
const month = async (person: number, code: string, on = today) =>
  getAttendanceMonth(
    { db, actor: await actor(person, on), code, today: on },
    { month: "2026-03" }
  )
const setup = async (code: string, body: unknown) =>
  saveAttendanceSetup({ db, actor: await actor(hr), code, today }, body)

beforeAll(async () => {
  await addSampleData(db)
  await db
    .update(officeSettings)
    .set({ attendanceStartsOn: "2026-03-02", leaveStartsOn: "2026-03-02" })
  await db.insert(holidays).values({ date: "2026-03-05", name: "Sample day" })
  await setup("NG-0003", { deviceNumber: "3" })
  await addPunches(db, await actor(hr), {
    punches: [
      ["3", "2026-03-01 09:00:00"],
      ["3", "2026-03-02 09:05:10"],
      ["3", "2026-03-02 13:00:00"],
      ["3", "2026-03-02 18:03:00"],
      ["3", "2026-03-03 09:30:00"],
      ["3", "2026-03-03 12:00:00"],
      // Just after midnight in Dhaka, which is the day before in UTC.
      ["3", "2026-03-09 00:10:00"],
    ],
  })
})

it("works out each day from punches, holidays and the weekend", async () => {
  const { days, totals, shift } = await month(3, "NG-0003")
  expect(
    days.map(({ date, result, firstAt }) => [date.slice(8), result, firstAt])
  ).toEqual([
    ["10", "open", null],
    ["09", "open", "00:10"],
    ["08", "absent", null],
    ["07", "weekend", null],
    ["06", "weekend", null],
    ["05", "holiday", null],
    ["04", "absent", null],
    ["03", "half", "09:30"],
    ["02", "present", "09:05"],
  ])
  expect(days.at(-1)).toMatchObject({ lastAt: "18:03", minutes: 538 })
  expect(totals).toEqual({
    present: 1.5,
    absent: 2.5,
    leave: 0,
    missing: 0,
    late: 1,
  })
  expect(shift).toMatchObject({ name: "Office hours", startsAt: "09:00" })
})

it("fills days with approved leave only", async () => {
  const [casual] = await db
    .select()
    .from(leaveTypes)
    .where(eq(leaveTypes.name, "Casual leave"))
  const person = await actor(3)
  const id = await requestLeave(db, person, today, {
    typeId: casual.id,
    startsOn: "2026-03-04",
    endsOn: "2026-03-04",
    halfDay: null,
    note: null,
  })
  const resultOf = async () =>
    (await month(3, "NG-0003")).days.find(({ date }) => date === "2026-03-04")
  expect(await resultOf()).toMatchObject({ result: "absent", leave: null })
  for (const person of [lead, 1]) {
    await decideLeave(db, await actor(person), id, { approve: true }, today)
  }
  expect(await resultOf()).toMatchObject({
    result: "leave",
    leave: { typeName: "Casual leave", halfDay: null },
  })
})

it("uses the shift the person had on each day", async () => {
  const { id } = await addShift(db, await actor(hr), today, {
    name: "Late start",
    startsAt: "10:00",
    endsAt: "19:00",
    graceMinutes: 0,
    fullDayHours: 2,
  })
  await setup("NG-0003", {
    deviceNumber: "3",
    shift: { id, effectiveFrom: "2026-03-03" },
  })
  const { days, shift } = await month(3, "NG-0003")
  expect(shift?.name).toBe("Late start")
  expect(days.find(({ date }) => date === "2026-03-03")).toMatchObject({
    result: "present",
    lateMinutes: null,
  })
})

it("counts days as present for someone who doesn't use the device", async () => {
  const results = async () =>
    Object.fromEntries(
      (await month(2, "NG-0002")).days.map(({ date, result }) => [
        date.slice(8),
        result,
      ])
    )
  expect(await results()).toMatchObject({ "03": "absent", "10": "open" })

  const use = (usesDevice: boolean, effectiveFrom: string) =>
    setup("NG-0002", {
      deviceNumber: null,
      deviceUse: { usesDevice, effectiveFrom },
    })
  await use(false, "2026-03-03")
  await use(true, "2026-03-08")
  expect(await results()).toMatchObject({
    "02": "absent",
    "03": "present",
    "05": "holiday",
    "06": "weekend",
    "08": "absent",
    "10": "open",
  })
  // A choice from an earlier day replaces the later one.
  await use(false, "2026-03-04")
  expect(await results()).toMatchObject({ "08": "present", "10": "present" })
  await expect(use(false, "2020-01-01")).rejects.toMatchObject({
    code: "date_conflict",
  })
})

it("leaves out days before joining and after leaving", async () => {
  // Number 7 left on 1 July.
  const july = await getAttendanceMonth(
    {
      db,
      actor: await actor(hr, "2026-07-20"),
      code: "NG-0007",
      today: "2026-07-20",
    },
    { month: "2026-07" }
  )
  expect(july.days).toEqual([])
})

it("shows a month only to the person, their manager and HR", async () => {
  for (const person of [3, lead, hr]) {
    expect((await month(person, "NG-0003")).employee.code).toBe("NG-0003")
  }
  for (const person of [2, 6]) {
    await expect(month(person, "NG-0003")).rejects.toThrow(Refusal)
  }
})

it("shows managers their own team, and HR everyone", async () => {
  const team = async (person: number, date = "2026-03-02") =>
    (
      await getAttendanceTeam(db, await actor(person), today, { date })
    ).people.map(({ employee, day }) => [employee.code, day.result])
  expect(await team(lead)).toEqual([
    ["NG-0003", "present"],
    ["NG-0006", "absent"],
  ])
  expect(await team(hr)).toHaveLength(8)
  expect(await team(2)).toEqual([])
  expect(await team(hr, "2026-03-11")).toEqual([])
})

it("reports the month of everyone, for HR only", async () => {
  const report = async (person: number, after: number | null = null) =>
    getAttendanceReport(db, await actor(person), today, {
      month: "2026-03",
      after,
    })
  const { people, next } = await report(hr)
  expect(next).toBeNull()
  expect(people).toHaveLength(8)
  const own = await month(3, "NG-0003")
  expect(people[2]).toEqual({
    employee: own.employee,
    department: "IT",
    days: own.days,
    totals: own.totals,
  })
  expect(
    (await report(hr, 6)).people.map(({ employee }) => employee.code)
  ).toEqual(["NG-0007", "NG-0008"])
  for (const person of [2, lead, 6]) {
    await expect(report(person)).rejects.toThrow(Refusal)
  }
})

it("shows who came late or isn't in yet, once punches arrive today", async () => {
  const at = async (time: string) =>
    (
      await getAttendanceTeam(
        db,
        await actor(lead),
        today,
        { date: today },
        new Date(`${today}T${time}:00+06:00`)
      )
    ).people.map(({ day }) => [day.lateMinutes, day.isNotIn])
  // Number 3 starts at 10:00 by now.
  const nothing = [null, false]
  expect(await at("11:00")).toEqual([nothing, nothing])

  await addPunches(db, await actor(hr), {
    punches: [["3", `${today} 10:20:00`]],
  })
  expect(await at("10:20")).toEqual([
    [20, false],
    [null, true],
  ])
})
