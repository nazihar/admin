import { gte } from "drizzle-orm"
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
import { getAttendanceMonth, getAttendanceTeam } from "./attendance"
import { saveAttendanceSetup } from "./attendance-settings"
import {
  decideCorrection,
  enterCorrection,
  enterTeamCorrection,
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
    { db, actor: await actor(asker), code: "NZ-0003", today },
    { month: "2026-03" }
  )
const dayNow = async (date = day) =>
  (await month()).days.find((entry) => entry.date === date)

beforeAll(async () => {
  await addSampleData(db)
  await db.update(officeSettings).set({ attendanceStartsOn: "2026-02-20" })
  await saveAttendanceSetup(
    { db, actor: await actor(hr), code: "NZ-0003", today },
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
  await expect(
    enterTeamCorrection(db, await actor(hr), today, {
      codes: ["NZ-0003"],
      correction: { ...times, endedAt: null },
    })
  ).rejects.toMatchObject({ code: "invalid", fields: ["endedAt"] })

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
    { db, actor: await actor(asker), code: "NZ-0003", today: tomorrow },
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
    await expect(
      send({ ...times, kind, date: addDays(day, 1) })
    ).rejects.toMatchObject({ code: "invalid" })
  }
)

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
      { db, actor: await actor(person), code: `NZ-000${about}`, today },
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

it("lets HR correct a day for many people at once", async () => {
  const enter = async (person: number, codes: string[], body: object = times) =>
    enterTeamCorrection(db, await actor(person), today, {
      codes,
      correction: body,
    })
  const day = async (code: string) =>
    (
      await getAttendanceTeam(db, await actor(hr), today, { date: times.date })
    ).people.find(({ employee }) => employee.code === code)
  await enter(hr, ["NZ-0003", "NZ-0006"])
  for (const code of ["NZ-0003", "NZ-0006"]) {
    expect(await day(code)).toMatchObject({
      isWaiting: false,
      day: { result: "present", firstAt: "09:00" },
    })
  }
  const [saved] = await db.select().from(requests)
  expect(
    await getRequest(db, await actor(lead), saved.id, today)
  ).toMatchObject({ status: "approved", isEntered: true })

  const refused = async (...args: Parameters<typeof enter>) => {
    const before = await db.$count(requests)
    const code = await enter(...args).then(
      () => "accepted",
      (error: { code: string }) => error.code
    )
    // All or nothing.
    expect(await db.$count(requests)).toBe(before)
    return code
  }
  for (const person of [asker, lead, admin]) {
    expect(await refused(person, ["NZ-0002"])).toBe("not_allowed")
  }
  expect(await refused(hr, ["NZ-0002", "NZ-0001"])).toBe("not_allowed")
  expect(await refused(hr, ["NZ-0002", "NZ-0999"])).toBe("invalid")
  expect(await refused(hr, [])).toBe("invalid")
  for (const date of [addDays(today, 1), "2026-02-19"]) {
    const home = { kind: "home", date, note: "Sample" }
    expect(await refused(hr, ["NZ-0002"], home)).toBe("invalid")
  }
  await send(times, stranger)
  expect(await day("NZ-0002")).toMatchObject({ isWaiting: true })
  expect(await refused(hr, ["NZ-0002", "NZ-0003"])).toBe("already_pending")
})
