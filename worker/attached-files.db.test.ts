import { and, desc, eq, ne, notInArray } from "drizzle-orm"
import { afterAll, beforeAll, expect, it } from "vitest"

import {
  addSampleData,
  noAuth,
  sampleSignIn,
  testIdentify,
} from "../db/sample-data"
import {
  activityLog,
  employees,
  equipment,
  equipmentTypes,
  files,
  notices,
  requests,
  tasks,
  users,
} from "../db/schema"
import { freshDatabase } from "../db/test-database"
import {
  encryptedSize,
  mostAttached,
  type AttachedFiles,
  type FilePlace,
  type Upload,
} from "../shared/files"
import { officeToday } from "../shared/today"
import { createApp } from "./app"
import type { FileStore } from "./file-store"

const { db, close } = await freshDatabase()
afterAll(close)
beforeAll(() => addSampleData(db))

/** How large each stored file is. */
const stored = new Map<string, number>()
const fileStore: FileStore = {
  uploadAddress: (id) => Promise.resolve(`https://files.example/${id}`),
  openAddress: (id) => Promise.resolve(`https://files.example/${id}`),
  sizeOf: (id) => Promise.resolve(stored.get(id) ?? null),
  read: () => Promise.reject(new Error("Not part of this test")),
  write: () => Promise.reject(new Error("Not part of this test")),
  remove: (id) => Promise.resolve(void stored.delete(id)),
}
const app = createApp({
  connectAuth: noAuth,
  identify: testIdentify,
  openDatabase: () => Promise.resolve({ db, close: () => Promise.resolve() }),
  fileStore,
})

const hr = 1
const manager = 5
const employee = 3
const colleague = 2

async function send<T = unknown>(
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
    {
      APP_ENV: "test",
      ID_ENCRYPTION_KEY: "made-up key for tests, long enough to be accepted",
    }
  )
  const text = await response.text()
  return {
    status: response.status,
    body: (text ? JSON.parse(text) : null) as T,
  }
}

let count = 0
const newFile = () => ({
  name: "Note.pdf",
  type: "application/pdf",
  size: 1000,
  fingerprint: String(++count).padStart(64, "0"),
})

const start = (
  person: number,
  place: FilePlace,
  id: string,
  file = newFile()
) => send<Upload>(person, "POST", `/files/${place}/${id}`, file)

async function add(person: number, place: FilePlace, id: string) {
  const { status, body } = await start(person, place, id)
  expect(status).toBe(201)
  stored.set(body.id, encryptedSize(1000))
  const path = `/files/${place}/${id}/${body.id}`
  expect((await send(person, "POST", `${path}/finish`)).status).toBe(204)
  return path
}
const filesFor = async (person: number, place: FilePlace, id: string) =>
  (await send<AttachedFiles | null>(person, "GET", `/files/${place}/${id}`))
    .body
const actions = async () =>
  (
    await db.select().from(activityLog).orderBy(desc(activityLog.id)).limit(1)
  ).map(({ action, details }) => ({ action, details }))

async function newLeave(status: "pending" | "approved") {
  const [person] = await db
    .select({ id: employees.id })
    .from(employees)
    .where(eq(employees.code, "NZ-0003"))
  const [user] = await db.select({ id: users.id }).from(users).limit(1)
  const isDecided = status === "approved"
  const [{ id }] = await db
    .insert(requests)
    .values({
      kind: "leave",
      status,
      employeeId: person.id,
      before: {},
      after: {},
      decidedBy: isDecided ? user.id : null,
      decidedAt: isDecided ? new Date() : null,
    })
    .returning({ id: requests.id })
  return id
}

it("only the person and HR learn about a sick note", async () => {
  const id = await newLeave("pending")
  const path = await add(employee, "leave", id)

  for (const person of [manager, colleague]) {
    expect(await filesFor(person, "leave", id)).toBeNull()
    expect((await send(person, "POST", `${path}/open`)).status).toBe(404)
    expect((await send(person, "DELETE", path)).status).toBe(404)
    expect((await start(person, "leave", id)).status).toBe(404)
  }
  expect(await filesFor(hr, "leave", id)).toMatchObject({
    canAdd: true,
    files: [{ name: "Note.pdf", canRemove: true }],
  })
  expect((await send(hr, "POST", `${path}/open`)).status).toBe(200)
  expect(await actions()).toEqual([
    { action: "file.opened", details: { field: "leave", id } },
  ])
})

it("once leave is approved, only HR removes its files", async () => {
  const id = await newLeave("approved")
  const path = await add(employee, "leave", id)

  expect(await filesFor(employee, "leave", id)).toMatchObject({
    canAdd: true,
    files: [{ canRemove: false }],
  })
  expect((await send(employee, "DELETE", path)).status).toBe(403)
  expect((await send(hr, "DELETE", path)).status).toBe(204)
  expect((await send(hr, "POST", `${path}/open`)).status).toBe(404)
  expect(await filesFor(hr, "leave", id)).toMatchObject({ files: [] })
})

it("everyone opens the files of a notice, and only HR changes them", async () => {
  const [{ id }] = await db
    .insert(notices)
    .values({
      title: "Sample",
      body: "Sample",
      shownUntil: "2030-01-01",
      writtenBy: (await db.select({ id: users.id }).from(users).limit(1))[0].id,
    })
    .returning({ id: notices.id })
  const path = await add(hr, "notice", id)

  expect(await filesFor(colleague, "notice", id)).toMatchObject({
    canAdd: false,
    files: [{ canRemove: false }],
  })
  expect((await send(colleague, "POST", `${path}/open`)).status).toBe(200)
  expect((await start(colleague, "notice", id)).status).toBe(403)
  expect((await send(colleague, "DELETE", path)).status).toBe(403)

  // Its files are deleted some days after the notice.
  expect((await send(hr, "DELETE", `/notices/${id}`)).status).toBe(204)
  const fileId = path.split("/").at(-1)!
  const [file] = await db.select().from(files).where(eq(files.id, fileId))
  expect(file.removedAt).not.toBeNull()
})

it("shows the files of equipment to those who see the equipment", async () => {
  const [type] = await db.select().from(equipmentTypes).limit(1)
  const [{ id }] = await db
    .insert(equipment)
    .values({ typeId: type.id, name: "Sample laptop" })
    .returning({ id: equipment.id })
  const path = await add(hr, "equipment", id)

  expect(await filesFor(colleague, "equipment", id)).toBeNull()
  expect((await send(colleague, "POST", `${path}/open`)).status).toBe(404)
  expect(await filesFor(6, "equipment", id)).toMatchObject({ canAdd: false })
  expect((await start(6, "equipment", id)).status).toBe(403)
})

it("a request to IT has files from both sides", async () => {
  const sent = await send<{ id: string }>(
    employee,
    "POST",
    "/office-requests",
    {
      kind: "it_help",
      subject: "Sample question",
      details: null,
      equipmentId: null,
    }
  )
  const { id } = sent.body
  const path = await add(employee, "office", id)
  await add(hr, "office", id)

  expect(await filesFor(colleague, "office", id)).toBeNull()
  expect(await filesFor(employee, "office", id)).toMatchObject({
    canAdd: true,
    files: [{ canRemove: true }, { canRemove: false }],
  })
  // A file can't be reached through another request.
  const other = path.replace(id, await newLeave("pending"))
  expect((await send(employee, "POST", `${other}/open`)).status).toBe(404)
  const wrong = other.replace("office", "leave")
  expect((await send(employee, "POST", `${wrong}/open`)).status).toBe(404)
})

it("the files of a task follow the task, and stay out of the log", async () => {
  const [giver] = await db
    .select({ id: users.id })
    .from(users)
    .innerJoin(employees, eq(employees.id, users.employeeId))
    .where(eq(employees.code, "NZ-0003"))
  const [doer] = await db
    .select({ id: employees.id })
    .from(employees)
    .where(eq(employees.code, "NZ-0005"))
  const [{ id }] = await db
    .insert(tasks)
    .values({
      title: "Sample",
      givenBy: giver.id,
      assigneeId: doer.id,
      isPrivate: true,
    })
    .returning({ id: tasks.id })
  const before = await actions()
  await add(5, "task", id)

  expect(await filesFor(employee, "task", id)).toMatchObject({
    canAdd: true,
    files: [{ canRemove: true }],
  })
  expect(await filesFor(hr, "task", id)).toBeNull()
  expect(await actions()).toEqual(before)
})

it("stops at the most files for one place", async () => {
  const id = await newLeave("pending")
  for (let sent = 0; sent < mostAttached; sent++) {
    expect((await start(employee, "leave", id)).status).toBe(201)
  }
  expect((await start(employee, "leave", id)).body).toMatchObject({
    error: "too_many_files",
  })
})

it("a repeating task shares the files of its giver with the next one", async () => {
  const given = await send<{ id: string }>(manager, "POST", "/tasks", {
    title: "Fill in the sample form",
    details: null,
    person: "NZ-0003",
    team: null,
    dueOn: officeToday(),
    priority: "medium",
    needsCheck: false,
    isPrivate: false,
    repeats: "week",
    steps: [],
    followers: [],
    projectId: null,
  })
  const { id } = given.body
  const form = (await add(manager, "task", id)).split("/").at(-1)!
  await add(employee, "task", id)
  const done = await send(employee, "POST", `/tasks/${id}/status`, {
    status: "done",
  })
  expect(done.status).toBe(204)

  const [next] = await db
    .select({ id: tasks.id })
    .from(tasks)
    .where(and(eq(tasks.title, "Fill in the sample form"), ne(tasks.id, id)))
  expect((await filesFor(employee, "task", id))?.files).toHaveLength(2)
  expect(await filesFor(employee, "task", next.id)).toMatchObject({
    files: [{ id: form, canRemove: false }],
  })

  // It stays with the other task until both have let go of it.
  const removedAt = async () =>
    (await db.select().from(files).where(eq(files.id, form)))[0].removedAt
  const remove = (task: string) =>
    send(manager, "DELETE", `/files/task/${task}/${form}`)
  expect((await remove(next.id)).status).toBe(204)
  expect(await filesFor(employee, "task", next.id)).toMatchObject({ files: [] })
  expect(await removedAt()).toBeNull()
  await send(manager, "POST", `/tasks/${id}/status`, { status: "todo" })
  expect((await remove(id)).status).toBe(204)
  expect(await removedAt()).not.toBeNull()
})

it("keeps a form for a team when its giver does the task once", async () => {
  const title = "Fill in the form of the team"
  const given = await send<{ id: string }>(hr, "POST", "/tasks", {
    title,
    details: null,
    person: null,
    team: "hr",
    dueOn: officeToday(),
    priority: "medium",
    needsCheck: false,
    isPrivate: false,
    repeats: "week",
    steps: [],
    followers: [],
    projectId: null,
  })
  let { id } = given.body
  const form = (await add(hr, "task", id)).split("/").at(-1)!
  const seen = [id]
  for (let time = 0; time < 2; time++) {
    expect((await send(hr, "POST", `/tasks/${id}/take`)).status).toBe(204)
    // Their own result, which stays with this one.
    await add(hr, "task", id)
    const done = { status: "done" }
    expect((await send(hr, "POST", `/tasks/${id}/status`, done)).status).toBe(
      204
    )
    const [next] = await db
      .select({ id: tasks.id })
      .from(tasks)
      .where(and(eq(tasks.title, title), notInArray(tasks.id, seen)))
    id = next.id
    seen.push(id)
    const found = (await filesFor(hr, "task", id))?.files
    expect(found?.map((file) => file.id)).toEqual([form])
  }
})
