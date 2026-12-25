import { afterAll, beforeAll, expect, it } from "vitest"

import {
  addSampleData,
  sampleSignIn,
  noAuth,
  testIdentify,
} from "../db/sample-data"
import { freshDatabase } from "../db/test-database"
import type { EmployeeRecord } from "../shared/employees"
import { officeToday } from "../shared/today"
import type { AttendanceSettings } from "../shared/attendance-settings"
import { createApp } from "./app"

const { db, close } = await freshDatabase()
afterAll(close)
beforeAll(() => addSampleData(db))

const app = createApp({
  connectAuth: noAuth,
  identify: testIdentify,
  openDatabase: () => Promise.resolve({ db, close: () => Promise.resolve() }),
})

const hr = 1
const others = [2, 3, 5, 6]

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

const settings = async () =>
  (await send(hr, "GET", "/attendance-settings")).body as AttendanceSettings
const setupOf = async (code: string, person = hr) =>
  ((await send(person, "GET", `/employees/${code}`)).body as EmployeeRecord)
    .attendanceSetup

const hours = {
  startsAt: "10:00",
  endsAt: "19:00",
  graceMinutes: 15,
  fullDayHours: 6.5,
}
const addShift = async (name: string) =>
  (await send(hr, "POST", "/shifts", { name, ...hours })).body as { id: string }

it("starts with common office hours for everyone", async () => {
  const { shifts, usualShiftId, startsOn } = await settings()
  expect(startsOn).toBe(officeToday())
  expect(shifts).toEqual([
    {
      id: usualShiftId,
      name: "Office hours",
      active: true,
      times: [
        {
          effectiveFrom: officeToday(),
          startsAt: "09:00",
          endsAt: "18:00",
          graceMinutes: 10,
          fullDayHours: 6,
        },
      ],
    },
  ])
  expect(await setupOf("NZ-0002")).toEqual({
    deviceNumber: null,
    shifts: [],
    usualShift: "Office hours",
    deviceUse: [],
  })
})

it("is for HR only, and never for their own record", async () => {
  const { usualShiftId } = await settings()
  const setup = { deviceNumber: "5" }
  for (const person of others) {
    for (const [method, path, body] of [
      ["GET", "/attendance-settings"],
      ["PATCH", "/attendance-settings", {}],
      ["POST", "/shifts", { name: "Late", ...hours }],
      ["PATCH", `/shifts/${usualShiftId}`, { name: "Late", active: true }],
      ["PUT", `/shifts/${usualShiftId}/times`, hours],
      ["DELETE", `/shifts/${usualShiftId}/times/2030-01-01`],
      ["PUT", "/employees/NZ-0004/attendance-setup", setup],
    ] as const) {
      // An admin needs the shifts for the record of someone in HR.
      const expected = person === 6 && method === "GET" ? 200 : 403
      expect((await send(person, method, path, body)).status).toBe(expected)
    }
    expect(await setupOf("NZ-0004", person)).toBeUndefined()
  }
  const own = "/employees/NZ-0001/attendance-setup"
  expect((await send(hr, "PUT", own, setup)).status).toBe(403)
})

it("adds a shift, and refuses a wrong one", async () => {
  const { id } = await addShift("Evening")
  expect((await settings()).shifts.at(1)).toMatchObject({
    id,
    name: "Evening",
    times: [hours],
  })
  expect(
    await send(hr, "POST", "/shifts", { name: "evening", ...hours })
  ).toMatchObject({ status: 409, body: { fields: ["name"] } })
  for (const [field, value] of [
    ["endsAt", "10:00"],
    ["startsAt", "25:00"],
    ["graceMinutes", -1],
    ["fullDayHours", 6.2],
  ] as const) {
    const wrong = { name: "Wrong", ...hours, [field]: value }
    expect(await send(hr, "POST", "/shifts", wrong)).toMatchObject({
      status: 422,
      body: { fields: [field] },
    })
  }
})

it("plans other hours, and cancels them only before they start", async () => {
  const { usualShiftId: id } = await settings()
  const times = `/shifts/${id}/times`
  const planned = { effectiveFrom: "2090-01-01", ...hours }
  await send(hr, "PUT", times, planned)
  await send(hr, "PUT", times, { ...planned, graceMinutes: 20 })
  expect((await settings()).shifts[0].times).toMatchObject([
    { effectiveFrom: "2090-01-01", graceMinutes: 20 },
    { effectiveFrom: officeToday(), graceMinutes: 10 },
  ])

  const cancel = (date: string) => send(hr, "DELETE", `${times}/${date}`)
  expect((await cancel(officeToday())).status).toBe(403)
  expect((await cancel("2090-01-02")).status).toBe(404)
  expect((await cancel("2090-01-01")).status).toBe(204)
  expect((await settings()).shifts[0].times).toHaveLength(1)
})

it("never leaves the office without a usual shift in use", async () => {
  const { usualShiftId } = await settings()
  const { id } = await addShift("Usual later")
  const change = (shift: string, active: boolean) =>
    send(hr, "PATCH", `/shifts/${shift}`, { name: `Shift ${shift}`, active })
  const choose = (shift: string) =>
    send(hr, "PATCH", "/attendance-settings", {
      usualShiftId: shift,
      startsOn: "2026-02-01",
    })

  expect((await change(usualShiftId, false)).status).toBe(422)
  expect((await change(id, false)).status).toBe(204)
  expect((await choose(id)).status).toBe(422)
  expect((await change(id, true)).status).toBe(204)
  expect((await choose(id)).status).toBe(204)
  expect(await settings()).toMatchObject({
    usualShiftId: id,
    startsOn: "2026-02-01",
  })
  await choose(usualShiftId)
})

it("saves a person's device number and dated shifts", async () => {
  const { id } = await addShift("Field team")
  const save = (code: string, body: unknown) =>
    send(hr, "PUT", `/employees/${code}/attendance-setup`, body)

  await save("NZ-0002", {
    deviceNumber: "0012",
    shift: { id, effectiveFrom: "2026-03-01" },
  })
  expect(await setupOf("NZ-0002")).toMatchObject({
    deviceNumber: "12",
    shifts: [{ effectiveFrom: "2026-03-01", shiftId: id, name: "Field team" }],
  })

  expect(await save("NZ-0003", { deviceNumber: "12" })).toMatchObject({
    status: 409,
    body: { fields: ["deviceNumber"] },
  })
  const early = { id, effectiveFrom: "2020-01-01" }
  expect(
    await save("NZ-0003", { deviceNumber: null, shift: early })
  ).toMatchObject({ status: 409, body: { fields: ["effectiveFrom"] } })

  await save("NZ-0002", { deviceNumber: null })
  expect(await setupOf("NZ-0002")).toMatchObject({
    deviceNumber: null,
    shifts: [{ shiftId: id }],
  })
})
