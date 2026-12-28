import { afterAll, beforeAll, expect, it } from "vitest"

import { addSampleData, giveRole, sampleSignIn } from "../db/sample-data"
import { holidays, officeSettings } from "../db/schema"
import { freshDatabase } from "../db/test-database"
import { addDays } from "../shared/leave-days"
import { findActor } from "./actor"
import { requestCorrection } from "./corrections"
import { getHomeAttendance } from "./home-attendance"
import { saveAttendanceSetup } from "./attendance-settings"
import { addPunches } from "./punches"

const { db, close } = await freshDatabase()
afterAll(close)

const [hr, it_, member, lead, admin] = [1, 2, 3, 5, 6]
// A Sunday. Friday and Saturday are the weekend.
const today = "2026-03-15"
const thursday = "2026-03-12"
const actor = async (person: number, on = today) =>
  (await findActor(db, sampleSignIn(person), on))!
const moment = (time: string, on = today) => new Date(`${on}T${time}:00+06:00`)
const device = (seenAt: Date, hasWorked = true) => ({
  devices: [
    {
      serial: "Sample",
      seenAt: seenAt.toISOString(),
      punchedAt: hasWorked ? seenAt.toISOString() : null,
      problemAt: null,
    },
  ],
})
const homeOf = async (
  person: number,
  time = "10:00",
  on = today,
  connection: Parameters<typeof getHomeAttendance>[3] = device(moment(time, on))
) =>
  getHomeAttendance(
    db,
    await actor(person, on),
    on,
    connection,
    moment(time, on)
  )
const nothing = { today: null, missing: null, team: null, silentSince: null }

beforeAll(async () => {
  await addSampleData(db)
  await giveRole(db, it_, "it")
  await db.update(officeSettings).set({ attendanceStartsOn: "2026-03-01" })
  for (const person of [member, admin]) {
    await saveAttendanceSetup(
      { db, actor: await actor(hr), code: `NZ-000${person}`, today },
      { deviceNumber: String(person) }
    )
  }
  await addPunches(db, await actor(hr), {
    punches: [
      [String(member), `${thursday} 09:02:00`],
      [String(admin), `${thursday} 09:00:00`],
      [String(admin), `${thursday} 18:00:00`],
      [String(admin), `${today} 09:20:00`],
    ],
  })
})

it("shows nothing without a device that works", async () => {
  expect(await homeOf(hr, "10:00", today, null)).toEqual(nothing)
  expect(await homeOf(hr, "10:00", today, { devices: [] })).toEqual(nothing)
})

it("shows one's own punch, and the last working day without one", async () => {
  expect(await homeOf(admin)).toEqual({
    ...nothing,
    today: { firstAt: "09:20", isNotIn: false, isAsked: false },
  })
  expect(await homeOf(member)).toEqual({
    ...nothing,
    today: { firstAt: null, isNotIn: true, isAsked: false },
    missing: { date: thursday, at: "09:02" },
  })
  expect((await homeOf(it_)).missing).toEqual({ date: thursday, at: null })
  // Before anyone came, nobody is late, but Thursday is over.
  expect(await homeOf(member, "08:00")).toMatchObject({
    today: { isNotIn: false },
    missing: { date: thursday },
  })
})

it("counts a manager's team, and everyone for HR", async () => {
  expect((await homeOf(lead)).team).toEqual({ notIn: 1, late: 1, expected: 0 })
  expect((await homeOf(lead, "08:30")).team).toEqual({
    notIn: 0,
    late: 0,
    expected: 2,
  })
  const everyone = (await homeOf(hr)).team!
  expect(everyone.late).toBe(1)
  expect(everyone.notIn).toBeGreaterThan(1)
})

it("stays away on a day off", async () => {
  const friday = addDays(thursday, 1)
  expect(await homeOf(hr, "10:00", friday)).toMatchObject({
    today: null,
    team: null,
  })
})

it("goes away once the person asked", async () => {
  const ask = async (date: string, endedAt: string | null) =>
    requestCorrection(db, await actor(member), today, {
      kind: "times",
      date,
      startedAt: "09:00",
      endedAt,
      note: "Forgot to punch",
    })
  await ask(today, null)
  await ask(thursday, "18:00")
  expect(await homeOf(member)).toMatchObject({
    today: { isNotIn: true, isAsked: true },
    missing: null,
  })
})

it("tells only HR and admins that the device is silent", async () => {
  const seenAt = moment("09:15")
  const silent = { ...nothing, silentSince: seenAt.toISOString() }
  const at = (person: number, time: string, connection = device(seenAt)) =>
    homeOf(person, time, today, connection)
  expect(await at(hr, "10:00")).toEqual(silent)
  expect(await at(admin, "10:00")).toEqual(silent)
  for (const person of [it_, member, lead]) {
    expect(await at(person, "10:00")).toEqual(nothing)
  }
  // It may be switched off at night and on days off, or never have worked.
  expect(await at(hr, "18:30")).toEqual(nothing)
  expect(await at(hr, "10:00", device(seenAt, false))).toEqual(nothing)
  await db.insert(holidays).values({ date: today, name: "Sample day" })
  expect(await at(hr, "10:00")).toEqual(nothing)
})
