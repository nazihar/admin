import { eq, gte } from "drizzle-orm"
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest"

import { addSampleData, sampleSignIn } from "../db/sample-data"
import {
  attendanceCorrections,
  officeSettings,
  punches,
  requests,
} from "../db/schema"
import { freshDatabase } from "../db/test-database"
import { addDays } from "../shared/leave-days"
import { findActor } from "./actor"
import { getAttendanceMonth } from "./attendance"
import { saveAttendanceSetup } from "./attendance-settings"
import {
  decideCorrection,
  enterCorrection,
  requestCorrection,
} from "./corrections"
import { addPunches } from "./punches"
import { getRequest, listRequests } from "./request-lists"
import { withdrawRequest } from "./requests"

const { db, close } = await freshDatabase()
afterAll(close)

const [hr, , asker, , lead, admin] = [1, 2, 3, 4, 5, 6]
const stranger = 2
// A Tuesday.
const today = "2026-03-10"
const day = "2026-03-04"
const actor = async (person: number) =>
  (await findActor(db, sampleSignIn(person), today))!
const times = {
  kind: "times",
  date: day,
  startedAt: "09:00",
  endedAt: "18:00",
  note: "Forgot to punch",
}
const send = async (body: object = times, person = asker) =>
  requestCorrection(db, await actor(person), today, body)
const decide = async (id: string, person = lead, approve = true) =>
  decideCorrection(
    db,
    await actor(person),
    id,
    approve ? { approve } : { approve, reason: "No" },
    today
  )
const approveFully = async (id: string) => {
  await decide(id)
  await decide(id, hr)
}
const month = async () =>
  getAttendanceMonth(
    { db, actor: await actor(asker), code: "NG-0003", today },
    { month: "2026-03" }
  )
const dayNow = async (date = day) =>
  (await month()).days.find((entry) => entry.date === date)

beforeAll(async () => {
  await addSampleData(db)
  await db.update(officeSettings).set({ attendanceStartsOn: "2026-02-20" })
  await saveAttendanceSetup(
    { db, actor: await actor(hr), code: "NG-0003", today },
    { deviceNumber: "3" }
  )
  await addPunches(db, await actor(hr), {
    punches: [
      ["3", `${day} 09:40:00`],
      ["3", "2026-03-09 09:00:00"],
    ],
  })
})
beforeEach(async () => {
  await db.delete(attendanceCorrections)
  await db.delete(requests)
})

it("changes the day only once it is approved", async () => {
  const id = await send()
  expect(await dayNow()).toMatchObject({ result: "missing", firstAt: "09:40" })
  expect((await month()).waiting).toEqual({ [day]: id })

  await decide(id)
  expect(await dayNow()).toMatchObject({ result: "missing" })
  await decide(id, hr)
  expect(await dayNow()).toMatchObject({
    result: "present",
    firstAt: "09:00",
    lastAt: "18:00",
    lateMinutes: null,
    correctedBy: id,
  })
  expect((await month()).waiting).toEqual({})

  // A later correction counts instead of the first one.
  await approveFully(await send({ ...times, endedAt: "12:00" }))
  expect(await dayNow()).toMatchObject({ result: "half", lastAt: "12:00" })
})

it("can leave out the end of today, where the last punch counts", async () => {
  await expect(send({ ...times, endedAt: null })).rejects.toMatchObject({
    code: "invalid",
    fields: ["endedAt"],
  })

  const id = await send({ ...times, date: today, endedAt: null })
  await approveFully(id)
  const open = { firstAt: "09:00", lastAt: null, lateMinutes: null }
  expect(await dayNow(today)).toMatchObject({ result: "open", ...open })

  // The next day, after a punch in the evening.
  const tomorrow = addDays(today, 1)
  await addPunches(db, await actor(hr), {
    punches: [
      ["3", `${today} 18:05:00`],
      ["3", `${tomorrow} 09:00:00`],
    ],
  })
  const { days } = await getAttendanceMonth(
    { db, actor: await actor(asker), code: "NG-0003", today: tomorrow },
    { month: "2026-03" }
  )
  expect(days.find(({ date }) => date === today)).toMatchObject({
    result: "present",
    firstAt: "09:00",
    lastAt: "18:05",
  })
  await db.delete(punches).where(gte(punches.punchedAt, new Date(today)))
})

it("changes nothing after a refusal or a withdrawal", async () => {
  await decide(await send(), lead, false)
  await withdrawRequest(db, await actor(asker), await send())
  expect(await dayNow()).toMatchObject({ result: "missing" })
})

it.each(["home", "visit"])(
  "counts an approved %s as work, also on a day still to come",
  async (kind) => {
    const elsewhere = { kind, date: day, note: "Sample reason" }
    const id = await send(elsewhere)
    await decide(id)
    expect(await dayNow()).toMatchObject({ result: "missing" })
    await decide(id, hr)
    expect(await dayNow()).toMatchObject({ result: kind })
    expect((await month()).totals).toMatchObject({ present: 1, missing: 0 })

    await send({ ...elsewhere, date: addDays(today, 30) })
    await expect(
      send({ ...elsewhere, date: addDays(today, 31) })
    ).rejects.toMatchObject({ code: "invalid", fields: ["date"] })
  }
)

it("adds part of a day outside to the time in the office", async () => {
  await addPunches(db, await actor(hr), {
    punches: [["3", `${day} 13:40:00`]],
  })
  const home = {
    kind: "home",
    date: day,
    startedAt: "16:00",
    endedAt: "20:00",
    note: "Sample reason",
  }
  const meeting = {
    ...home,
    kind: "visit",
    startedAt: "09:00",
    endedAt: "09:40",
  }
  const id = await send(home)
  // Other parts and the hours in the office can be asked for beside it.
  const early = await send(meeting)
  const forgotten = await send()
  for (const other of [
    { ...home, startedAt: "19:00", endedAt: "21:00" },
    { ...meeting, startedAt: "09:30", endedAt: "10:00" },
    { kind: "visit", date: day, note: "All day" },
    times,
  ]) {
    await expect(send(other)).rejects.toMatchObject({ code: "already_pending" })
  }
  expect(await getRequest(db, await actor(lead), id, today)).toMatchObject({
    startedAt: "16:00",
    endedAt: "20:00",
    day: { result: "half" },
  })
  await decide(forgotten, lead, false)

  await decide(id)
  expect(await dayNow()).toMatchObject({ result: "half", parts: [] })
  await decide(id, hr)
  expect(await dayNow()).toMatchObject({
    result: "present",
    minutes: 480,
    lateMinutes: 40,
    correctedBy: null,
  })
  await approveFully(early)
  expect(await dayNow()).toMatchObject({
    minutes: 520,
    lateMinutes: null,
    parts: [
      { place: "visit", startedAt: "09:00", endedAt: "09:40" },
      { requestId: id, place: "home", startedAt: "16:00", endedAt: "20:00" },
    ],
  })

  // A later answer for the same time takes its place, and other days stay.
  await approveFully(await send({ ...home, endedAt: "17:00" }))
  expect(await dayNow()).toMatchObject({ result: "half", minutes: 340 })
  expect(await dayNow("2026-03-03")).toMatchObject({ parts: [] })

  // Corrected hours of the office count together with the parts.
  await approveFully(await send({ ...times, endedAt: "15:00" }))
  expect(await dayNow()).toMatchObject({ result: "present", minutes: 420 })
  // A whole day elsewhere counts more than its parts.
  await approveFully(await send({ kind: "home", date: day, note: "All day" }))
  expect(await dayNow()).toMatchObject({ result: "home" })
  await db
    .delete(punches)
    .where(eq(punches.punchedAt, new Date(`${day}T07:40:00Z`)))
})

it("refuses a part without both times, or on several days", async () => {
  const part = {
    kind: "visit",
    date: day,
    startedAt: "09:00",
    endedAt: "11:00",
    note: "Sample client",
  }
  for (const [change, field] of [
    [{ endedAt: undefined }, "endedAt"],
    [{ startedAt: undefined }, "startedAt"],
    [{ endedAt: "09:00" }, "endedAt"],
    [{ endsOn: addDays(day, 1) }, "endsOn"],
  ] as const) {
    await expect(send({ ...part, ...change })).rejects.toMatchObject({
      code: "invalid",
      fields: [field],
    })
  }
  await send({ ...part, date: addDays(today, 30) })
})

it("covers several days outside the office in one request", async () => {
  // From a Tuesday to a Sunday, with the weekend in between.
  const visit = {
    kind: "visit",
    date: "2026-03-03",
    endsOn: "2026-03-08",
    note: "Sample client",
  }
  const id = await send(visit)
  const waiting = Object.keys((await month()).waiting).sort()
  expect([waiting[0], waiting.length, waiting.at(-1)]).toEqual([
    "2026-03-03",
    6,
    "2026-03-08",
  ])
  // Another request for any of these days has to wait.
  for (const other of [
    { ...times, date: "2026-03-08" },
    { ...visit, date: "2026-03-01", endsOn: "2026-03-03" },
  ]) {
    await expect(send(other)).rejects.toMatchObject({ code: "already_pending" })
  }

  await approveFully(id)
  const results = Object.fromEntries(
    (await month()).days.map(({ date, result }) => [date.slice(8), result])
  )
  expect(results).toMatchObject({
    "03": "visit",
    "05": "visit",
    "06": "weekend",
    "08": "visit",
  })
  expect(results["02"]).not.toBe("visit")
  expect(results["09"]).not.toBe("visit")
  expect(await getRequest(db, await actor(asker), id, today)).toMatchObject({
    date: visit.date,
    endsOn: visit.endsOn,
    day: null,
  })

  for (const endsOn of ["2026-03-02", addDays(today, 31)]) {
    await expect(send({ ...visit, endsOn })).rejects.toMatchObject({
      code: "invalid",
      fields: ["endsOn"],
    })
  }
  await expect(send({ ...times, endsOn: "2026-03-05" })).rejects.toMatchObject({
    code: "invalid",
  })
})

it("refuses wrong days and times, and a second request for a day", async () => {
  for (const [change, field] of [
    [{ date: addDays(today, 1) }, "date"],
    [{ date: addDays(today, -31) }, "date"],
    [{ date: "2026-02-19" }, "date"],
    [{ endedAt: "09:00" }, "endedAt"],
    [{ note: " " }, "note"],
  ] as const) {
    await expect(send({ ...times, ...change })).rejects.toMatchObject({
      code: "invalid",
      fields: [field],
    })
  }
  await send()
  await expect(send()).rejects.toMatchObject({ code: "already_pending" })
})

it("goes to the manager, and then to HR, and nobody else can open it", async () => {
  const id = await send()
  const lists = async (person: number) =>
    listRequests(db, await actor(person), today)
  const ids = (list: { id: string }[]) => list.map((request) => request.id)
  expect(ids((await lists(lead)).toDecide)).toEqual([id])
  expect(ids((await lists(hr)).waitingForOthers)).toEqual([id])
  expect(ids((await lists(asker)).mine)).toEqual([id])

  for (const person of [stranger, admin]) {
    await expect(
      getRequest(db, await actor(person), id, today)
    ).rejects.toMatchObject({ code: "not_found" })
    await expect(decide(id, person)).rejects.toMatchObject({
      code: "not_allowed",
    })
  }
  await expect(decide(id, asker)).rejects.toMatchObject({ code: "not_allowed" })
  expect(await getRequest(db, await actor(lead), id, today)).toMatchObject({
    kind: "attendance_correction",
    startedAt: "09:00",
    note: "Forgot to punch",
    day: { result: "missing" },
    canDecide: true,
  })

  await expect(decide(id, hr)).rejects.toMatchObject({ code: "not_allowed" })
  await decide(id)
  expect(ids((await lists(hr)).toDecide)).toEqual([id])
  await decide(id, hr)
  await expect(decide(id)).rejects.toMatchObject({ code: "already_decided" })
  expect(ids((await lists(lead)).decided)).toEqual([id])
})

it("lets HR correct a day for others at once", async () => {
  const enter = async (person: number, about: number, body: object = times) =>
    enterCorrection(
      { db, actor: await actor(person), code: `NG-000${about}`, today },
      body
    )
  const id = await enter(hr, asker)
  expect(await dayNow()).toMatchObject({ result: "present", correctedBy: id })
  expect(await getRequest(db, await actor(lead), id, today)).toMatchObject({
    status: "approved",
    isEntered: true,
    canDecide: false,
  })

  // A request that waits has to be answered first.
  await send()
  await expect(enter(hr, asker)).rejects.toMatchObject({
    code: "already_pending",
  })
  for (const [person, about] of [
    [hr, hr],
    [lead, asker],
    [asker, asker],
    [admin, asker],
  ]) {
    await expect(enter(person, about)).rejects.toMatchObject({
      code: "not_allowed",
    })
  }
  await enter(admin, hr)
})
