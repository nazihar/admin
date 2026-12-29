import { eq } from "drizzle-orm"
import { afterAll, beforeEach, expect, it } from "vitest"

import {
  addSampleData,
  giveRole,
  noAuth,
  sampleSignIn,
  testIdentify,
} from "../db/sample-data"
import {
  activityLog,
  employees,
  officeEvents,
  officeRequests,
  userRoles,
  users,
} from "../db/schema"
import { freshDatabase } from "../db/test-database"
import type { Me } from "../shared/employees"
import type { EquipmentDetails } from "../shared/equipment"
import type { Home } from "../shared/home"
import type { Lists } from "../shared/lists"
import type {
  NewOfficeRequest,
  OfficeDetails,
  OfficeRequests,
  OfficeSummary,
} from "../shared/office-requests"
import type { ExportedRequest } from "../shared/request-export"
import type { RequestLists } from "../shared/requests"
import { officeToday } from "../shared/today"
import { createApp } from "./app"

const { db, close } = await freshDatabase()
afterAll(close)
await addSampleData(db)

const app = createApp({
  connectAuth: noAuth,
  identify: testIdentify,
  openDatabase: () => Promise.resolve({ db, close: () => Promise.resolve() }),
})

const hr = 1
const it4 = 4
const manager = 5
/** Reports to number 5, like the admin, who is number 6. */
const employee = 3
const admin = 6
const colleague = 2
const today = officeToday()

beforeEach(async () => {
  await db.delete(officeEvents)
  await db.delete(officeRequests)
  await db.delete(userRoles).where(eq(userRoles.role, "it"))
  await giveRole(db, it4, "it")
})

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

const ask = (person: number, changes: Partial<NewOfficeRequest> = {}) =>
  send(person, "POST", "/office-requests", {
    kind: "it_help",
    subject: "Sample question",
    details: null,
    equipmentId: null,
    ...changes,
  })
const idOf = ({ body }: { body: unknown }) => (body as { id: string }).id
const askFor = async (kind: NewOfficeRequest["kind"], person = employee) =>
  idOf(await ask(person, { kind }))
const move = async (person: number, id: string, type: string, body?: unknown) =>
  (await send(person, "POST", `/office-requests/${id}/${type}`, body)).status
const read = async (person: number, id: string) =>
  (await send(person, "GET", `/office-requests/${id}`)).body as OfficeDetails
const listsOf = async (person: number) =>
  (await send(person, "GET", "/requests")).body as RequestLists
const workOf = async (person: number) =>
  ((await send(person, "GET", "/home")).body as Home).officeWork
const ids = (requests: { id: string }[] = []) => requests.map(({ id }) => id)

async function addEquipment(changes: Record<string, unknown> = {}) {
  const { equipmentTypes } = (await send(hr, "GET", "/lists")).body as Lists
  return idOf(
    await send(hr, "POST", "/equipment", {
      name: "Sample Book 14",
      typeId: equipmentTypes[0].id,
      tag: null,
      serialNumber: null,
      note: null,
      location: null,
      shared: false,
      purchasedOn: null,
      price: null,
      supplier: null,
      warrantyEndsOn: null,
      ...changes,
    })
  )
}

it("goes straight to IT, except for new equipment", async () => {
  for (const kind of ["repair", "it_help", "stationery", "other"] as const) {
    const id = await askFor(kind)
    expect(await read(employee, id)).toMatchObject({
      status: "new",
      isMine: true,
      skippedManager: false,
    })
    expect(ids(await workOf(it4))).toContain(id)
  }
  const id = await askFor("equipment")
  expect(await read(employee, id)).toMatchObject({ status: "pending" })
  expect(ids(await workOf(it4))).not.toContain(id)
  expect(ids((await listsOf(manager)).toDecide)).toEqual([id])

  // IT already sees it, but waits for the manager.
  expect(await read(it4, id)).toMatchObject({
    canHandle: false,
    canGive: false,
  })
  expect(await move(it4, id, "start")).toBe(409)
  expect(await move(it4, id, "done", { message: null })).toBe(409)
  const refusal = { approve: false, reason: "No" }
  expect(await move(it4, id, "decision", refusal)).toBe(409)
})

it("lets only the manager approve", async () => {
  const id = await askFor("equipment")
  for (const person of [employee, it4]) {
    expect(await move(person, id, "decision", { approve: true })).toBe(403)
  }
  for (const person of [hr, admin, colleague]) {
    expect(await move(person, id, "decision", { approve: true })).toBe(404)
  }
  expect(await read(manager, id)).toMatchObject({ canApprove: true })
  expect(await move(manager, id, "decision", { approve: true })).toBe(204)
  expect(await move(manager, id, "decision", { approve: true })).toBe(409)
  const late = { approve: false, reason: "Changed my mind" }
  expect(await move(manager, id, "decision", late)).toBe(409)

  expect(await read(it4, id)).toMatchObject({
    status: "new",
    canHandle: true,
    skippedManager: false,
  })
  const { toDecide, decided } = await listsOf(manager)
  expect(toDecide).toEqual([])
  expect(ids(decided)).toEqual([id])
  // The manager follows it, but the rest is up to IT.
  expect(await move(manager, id, "start")).toBe(403)
  expect(await move(manager, id, "done", { message: null })).toBe(403)
  expect(await move(manager, id, "messages", { message: "Hello" })).toBe(409)
})

it("needs a reason to refuse, also from the manager", async () => {
  const id = await askFor("equipment")
  const refuse = (person: number, reason: string) =>
    move(person, id, "decision", { approve: false, reason })
  expect(await refuse(manager, " ")).toBe(422)
  expect(await refuse(manager, "Use the old one for now")).toBe(204)
  const { status, events, canWrite } = await read(employee, id)
  expect({ status, canWrite }).toEqual({ status: "refused", canWrite: false })
  expect(events).toMatchObject([
    { kind: "refused", message: "Use the old one for now" },
  ])
  expect(await move(it4, id, "start")).toBe(409)
})

it("goes to IT while the manager can't answer", async () => {
  const id = await askFor("equipment")
  const managers = db
    .select({ id: employees.id })
    .from(employees)
    .where(eq(employees.number, manager))
  const setLogin = (disabledAt: Date | null) =>
    db.update(users).set({ disabledAt }).where(eq(users.employeeId, managers))
  await setLogin(new Date())
  expect(await read(it4, id)).toMatchObject({
    status: "new",
    canHandle: true,
    skippedManager: true,
  })
  expect(ids(await workOf(it4))).toEqual([id])

  // Until someone starts on it, it is the manager's again.
  await setLogin(null)
  expect(await read(it4, id)).toMatchObject({ status: "pending" })
  await setLogin(new Date())
  expect(await move(it4, id, "start")).toBe(204)
  await setLogin(null)
  expect(await read(it4, id)).toMatchObject({ status: "in_progress" })
  expect(ids((await listsOf(manager)).toDecide)).toEqual([])
})

it("is hidden from everyone it isn't for", async () => {
  const help = await askFor("it_help")
  const message = { message: "Hello" }
  for (const person of [hr, admin, manager, colleague]) {
    const path = `/office-requests/${help}`
    expect((await send(person, "GET", path)).status).toBe(404)
    for (const [type, body] of [
      ["seen", undefined],
      ["start", undefined],
      ["withdraw", undefined],
      ["done", { message: null }],
      ["messages", message],
      ["reopen", message],
      ["decision", { approve: false, reason: "No" }],
      ["give", { equipmentId: await addEquipment(), date: today }],
    ] as const) {
      expect(await move(person, help, type, body)).toBe(404)
    }
    expect((await send(person, "GET", "/office-requests")).status).toBe(403)
    expect(await workOf(person)).toBeUndefined()
  }
  expect((await send(it4, "GET", "/office-requests")).status).toBe(200)
  expect(await read(employee, help)).toMatchObject({ events: [] })
})

it("does not let people answer their own request", async () => {
  const id = await askFor("it_help")
  expect(await move(employee, id, "start")).toBe(403)
  expect(await move(employee, id, "done", { message: null })).toBe(403)
  const refusal = { approve: false, reason: "No" }
  expect(await move(employee, id, "decision", refusal)).toBe(403)
  expect(await move(it4, id, "withdraw")).toBe(403)
})

it("tells the person about each update until they open it", async () => {
  const id = await askFor("it_help")
  const news = async () => {
    const [mine] = (await listsOf(employee)).mine.filter(
      (request) => request.id === id
    )
    return (mine as OfficeSummary).hasNews
  }
  expect(await news()).toBe(false)
  expect(await move(it4, id, "start")).toBe(204)
  expect(await move(it4, id, "start")).toBe(409)
  expect(await news()).toBe(true)
  expect(await move(employee, id, "seen")).toBe(204)
  expect(await news()).toBe(false)
  expect(await move(it4, id, "seen")).toBe(404)

  expect(await workOf(it4)).toEqual([])
  expect(
    await move(it4, id, "messages", { message: "Which printer is it?" })
  ).toBe(204)
  expect(await news()).toBe(true)
  expect(await workOf(it4)).toEqual([])
  // Their own message is not news for them, but it is for IT.
  await move(employee, id, "seen")
  expect(
    await move(employee, id, "messages", { message: "The one upstairs" })
  ).toBe(204)
  expect(await news()).toBe(false)
  expect(ids(await workOf(it4))).toEqual([id])

  expect(await move(it4, id, "done", { message: "New toner" })).toBe(204)
  expect(await news()).toBe(true)
  expect(await workOf(it4)).toEqual([])
  expect((await read(employee, id)).events.map(({ kind }) => kind)).toEqual([
    "started",
    "message",
    "message",
    "done",
  ])
})

it("can be opened again when it isn't solved", async () => {
  const id = await askFor("it_help")
  const again = { message: "It stopped again" }
  expect(await move(employee, id, "reopen", again)).toBe(409)
  await move(it4, id, "done", { message: null })
  expect(await move(it4, id, "reopen", again)).toBe(403)
  expect(await move(employee, id, "reopen", { message: "" })).toBe(422)
  expect(await move(employee, id, "messages", again)).toBe(409)
  expect(await move(employee, id, "reopen", again)).toBe(204)
  expect(await read(it4, id)).toMatchObject({ status: "new", canHandle: true })
})

it("can be withdrawn while it is open", async () => {
  const id = await askFor("equipment")
  expect(await move(employee, id, "withdraw")).toBe(204)
  expect(await move(employee, id, "withdraw")).toBe(409)
  expect(await move(manager, id, "decision", { approve: true })).toBe(409)
  expect(ids((await listsOf(manager)).decided)).toEqual([])
})

it("gives the equipment and finishes the request at once", async () => {
  const id = await askFor("equipment")
  const equipmentId = await addEquipment()
  const giving = { equipmentId, date: today }
  expect(await move(it4, id, "give", giving)).toBe(409)
  await move(manager, id, "decision", { approve: true })
  for (const person of [employee, manager]) {
    expect(await move(person, id, "give", giving)).toBe(403)
  }

  const shared = await addEquipment({ shared: true })
  expect(
    await move(it4, id, "give", { equipmentId: shared, date: today })
  ).toBe(409)
  // Nothing of it is saved when the equipment can't be given.
  expect(await read(it4, id)).toMatchObject({ status: "new" })

  expect(await move(it4, id, "give", giving)).toBe(204)
  expect(await read(employee, id)).toMatchObject({
    status: "done",
    givenEquipment: { name: "Sample Book 14" },
  })
  const { body } = await send(it4, "GET", `/equipment/${equipmentId}`)
  expect(body as EquipmentDetails).toMatchObject({
    status: "given",
    holder: { code: "NZ-0003" },
  })
})

it("never gives equipment to the one who gives it", async () => {
  const id = await askFor("equipment", it4)
  // As if the manager approved it.
  await db
    .update(officeRequests)
    .set({ status: "new" })
    .where(eq(officeRequests.id, id))
  expect(await read(it4, id)).toMatchObject({ canHandle: true, canGive: false })
  const giving = { equipmentId: await addEquipment(), date: today }
  expect(await move(it4, id, "give", giving)).toBe(403)
  expect(await read(it4, id)).toMatchObject({ status: "new" })
})

it("gives equipment only for a request for equipment", async () => {
  const id = await askFor("stationery")
  const giving = { equipmentId: await addEquipment(), date: today }
  expect(await move(it4, id, "give", giving)).toBe(403)
})

it("takes a repair only for what the person has", async () => {
  const mine = await addEquipment()
  const theirs = await addEquipment()
  const give = (id: string, person: string) =>
    send(hr, "POST", `/equipment/${id}/give`, { person, date: today })
  await give(mine, "NZ-0003")
  await give(theirs, "NZ-0002")
  const repair = (equipmentId: string) =>
    ask(employee, { kind: "repair", equipmentId })
  expect((await repair(theirs)).status).toBe(422)
  expect((await repair(await addEquipment())).status).toBe(422)
  const sent = await repair(mine)
  expect(sent.status).toBe(201)
  expect(await read(it4, idOf(sent))).toMatchObject({
    equipment: { id: mine },
  })
  const other = await ask(employee, { kind: "other", equipmentId: mine })
  expect(other.status).toBe(422)
})

it("checks what people send", async () => {
  expect((await ask(employee, { subject: " " })).status).toBe(422)
  expect((await ask(employee, { subject: "a".repeat(121) })).status).toBe(422)
  expect((await ask(employee, { kind: "leave" as "other" })).status).toBe(422)
  const { status } = await send(employee, "GET", "/office-requests/none")
  expect(status).toBe(422)
})

it("comes to HR while nobody is in IT", async () => {
  const id = await askFor("it_help")
  const handles = async (person: number) =>
    ((await send(person, "GET", "/me")).body as Me).handlesOffice
  expect([await handles(hr), await handles(it4)]).toEqual([false, true])

  await db.delete(userRoles).where(eq(userRoles.role, "it"))
  expect([await handles(hr), await handles(it4)]).toEqual([true, false])
  expect(ids(await workOf(hr))).toEqual([id])
  expect(await move(hr, id, "start")).toBe(204)
  expect((await send(it4, "GET", "/office-requests")).status).toBe(403)
  expect((await send(admin, "GET", "/office-requests")).status).toBe(403)
})

it("logs no words", async () => {
  const id = idOf(await ask(employee, { subject: "A secret wish" }))
  await move(it4, id, "messages", { message: "A secret answer" })
  await move(it4, id, "done", { message: "A secret end" })
  const log = await db.select().from(activityLog)
  expect(JSON.stringify(log)).not.toContain("secret")
  expect(log.at(-1)).toMatchObject({ action: "office_request.done" })
})

it("leaves out old closed requests until IT asks for them", async () => {
  const [{ id: employeeId }] = await db
    .select({ id: employees.id })
    .from(employees)
    .where(eq(employees.code, `NZ-000${employee}`))
  await db.insert(officeRequests).values(
    Array.from({ length: 201 }, () => ({
      employeeId,
      kind: "it_help" as const,
      subject: "Sample question",
      status: "done" as const,
    }))
  )
  const list = async (path: string) =>
    (await send(it4, "GET", `/office-requests${path}`)).body as OfficeRequests
  const latest = await list("")
  expect([latest.requests.length, latest.hasOlder]).toEqual([200, true])
  const all = await list("?all")
  expect([all.requests.length, all.hasOlder]).toEqual([201, false])
  expect((await send(employee, "GET", "/office-requests?all")).status).toBe(403)
})

it("exports who approved and answered, for whoever does IT's work", async () => {
  const id = await askFor("equipment")
  const other = await askFor("repair")
  await move(manager, id, "decision", { approve: true })
  await move(it4, id, "decision", { approve: false, reason: "Private words" })
  const save = (person: number, wanted: string[] | null) =>
    send(person, "POST", "/office-requests/export", { ids: wanted })
  for (const person of [employee, manager, admin]) {
    expect((await save(person, null)).status).toBe(403)
  }
  const all = (await save(it4, null)).body as ExportedRequest[]
  expect(ids(all.map(({ request }) => request)).sort()).toEqual(
    [id, other].sort()
  )

  const { body } = await save(it4, [id])
  expect(body).toMatchObject([
    {
      request: { id, status: "refused" },
      managerApproval: { by: { code: "NZ-0005" } },
      answer: { by: { code: "NZ-0004" } },
    },
  ])
  expect(JSON.stringify(body)).not.toContain("Private words")

  // Once it is open again, nobody has answered it yet.
  await move(it4, other, "done", { message: null })
  await move(employee, other, "reopen", { message: "Still broken" })
  expect((await save(it4, [other])).body).toMatchObject([
    { managerApproval: null, answer: null },
  ])
})
