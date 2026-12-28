import { desc, eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it } from "vitest"

import {
  addSampleData,
  noAuth,
  sampleSignIn,
  testIdentify,
} from "../db/sample-data"
import { activityLog, files } from "../db/schema"
import { freshDatabase } from "../db/test-database"
import { mostDocuments } from "../shared/documents"
import type { EmployeeRecord } from "../shared/employees"
import { encryptedSize, type OpenedFile, type Upload } from "../shared/files"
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
const employee = 3
const admin = 6
const record = "/employees/NZ-0003"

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
/** Each one is another file, unless a fingerprint is given. */
const newDocument = (changes = {}) => ({
  kind: "contract",
  file: {
    name: "Contract.pdf",
    type: "application/pdf",
    size: 1000,
    fingerprint: String(++count).padStart(64, "0"),
    ...changes,
  },
})

async function add(person: number, document = newDocument(), path = record) {
  const { status, body } = await send<Upload>(
    person,
    "POST",
    `${path}/documents`,
    document
  )
  expect(status).toBe(201)
  stored.set(body.id, encryptedSize(document.file.size))
  const finished = await send(
    person,
    "POST",
    `${path}/documents/${body.id}/finish`
  )
  expect(finished.status).toBe(204)
  return body
}
const listed = async (person: number, path = record) =>
  (await send<EmployeeRecord>(person, "GET", path)).body.documents
const move = (person: number, id: string, step: string) =>
  send(person, "POST", `${record}/documents/${id}/${step}`)
const remove = (person: number, id: string) =>
  send(person, "DELETE", `${record}/documents/${id}`)

it("HR adds a document, and only HR and the person see and open it", async () => {
  const { id, key } = await add(hr)
  for (const person of [hr, employee]) {
    expect(await listed(person)).toMatchObject([
      { id, kind: "contract", name: "Contract.pdf", isWaiting: false },
    ])
    const opened = await send<OpenedFile>(
      person,
      "POST",
      `${record}/documents/${id}/open`
    )
    expect(opened.body).toEqual({
      name: "Contract.pdf",
      type: "application/pdf",
      address: `https://files.example/${id}`,
      key,
      fingerprint: "1".padStart(64, "0"),
    })
    const [entry] = await db
      .select()
      .from(activityLog)
      .orderBy(desc(activityLog.id))
      .limit(1)
    expect(entry).toMatchObject({
      action: "document.opened",
      details: { field: "contract", fileId: id },
    })
  }

  // Their manager, a colleague and an admin outside HR.
  for (const person of [2, 5, admin]) {
    expect(await listed(person)).toBeUndefined()
    expect((await move(person, id, "open")).status).toBe(403)
    expect((await remove(person, id)).status).toBe(403)
    expect(
      (await send(person, "POST", `${record}/documents`, newDocument())).status
    ).toBe(403)
  }
  await remove(hr, id)
})

it("keeps the key of a file encrypted", async () => {
  const { id, key } = await add(hr)
  const [file] = await db.select().from(files).where(eq(files.id, id))
  expect(Buffer.from(file.keyEncrypted).toString("latin1")).not.toContain(key)
  await remove(hr, id)
})

it("a document from the person waits until HR accepts it", async () => {
  const { id } = await add(employee)
  expect(await listed(hr)).toMatchObject([{ id, isWaiting: true }])
  expect((await move(employee, id, "accept")).status).toBe(403)
  expect((await move(hr, id, "accept")).status).toBe(204)
  expect((await move(hr, id, "accept")).status).toBe(409)
  expect(await listed(employee)).toMatchObject([{ id, isWaiting: false }])

  // Now it is HR's to keep.
  expect((await remove(employee, id)).status).toBe(409)
  expect((await remove(hr, id)).status).toBe(204)

  const second = await add(employee)
  expect((await remove(employee, second.id)).status).toBe(204)
  expect(await listed(hr)).toEqual([])
  expect((await move(hr, second.id, "accept")).status).toBe(404)
  expect((await move(hr, second.id, "open")).status).toBe(404)
})

it("people in HR can't accept their own, but an admin can", async () => {
  const own = "/employees/NZ-0001"
  const { id } = await add(hr, newDocument(), own)
  const accept = (person: number) =>
    send(person, "POST", `${own}/documents/${id}/accept`)
  expect((await accept(hr)).status).toBe(403)
  expect((await accept(admin)).status).toBe(204)
})

it("shows a file only after all of it has arrived", async () => {
  const { body } = await send<Upload>(
    hr,
    "POST",
    `${record}/documents`,
    newDocument()
  )
  expect(await listed(hr)).toEqual([])
  expect((await move(hr, body.id, "open")).status).toBe(404)
  expect((await move(hr, body.id, "finish")).status).toBe(422)
  stored.set(body.id, 5)
  expect((await move(hr, body.id, "finish")).status).toBe(422)
  stored.set(body.id, encryptedSize(1000))
  expect((await move(employee, body.id, "finish")).status).toBe(404)
  expect((await move(hr, body.id, "finish")).status).toBe(204)
  expect((await move(hr, body.id, "finish")).status).toBe(404)
  await remove(hr, body.id)
})

it("a document can't be reached through someone else's record", async () => {
  const { id } = await add(hr)
  const path = `/employees/NZ-0005/documents/${id}/open`
  expect((await send(5, "POST", path)).status).toBe(404)
  await remove(hr, id)
})

it("refuses other types, large files and wrong names", async () => {
  for (const file of [
    { type: "text/html", name: "Page.html" },
    { name: "Macros.docm" },
    { name: "Program.exe" },
    { size: 10 * 1024 * 1024 + 1 },
    { size: 0 },
  ]) {
    const { status } = await send(
      hr,
      "POST",
      `${record}/documents`,
      newDocument(file)
    )
    expect(status).toBe(422)
  }
})

it("counts files that were never sent, and tries a failed one again", async () => {
  const path = "/employees/NZ-0005/documents"
  const start = (document = newDocument()) =>
    send<Upload>(5, "POST", path, document)

  const failed = newDocument()
  const first = await start(failed)
  const again = await start({ ...failed, kind: "nid" })
  expect(again.body).toEqual(first.body)
  // Someone else gets a file of their own, but only one of them counts.
  const other = await send<Upload>(hr, "POST", path, failed)
  expect(other.body.id).not.toBe(first.body.id)
  for (const { id } of [first.body, other.body]) {
    stored.set(id, encryptedSize(1000))
  }
  expect(
    (await send(5, "POST", `${path}/${first.body.id}/finish`)).status
  ).toBe(204)
  expect(
    (await send(hr, "POST", `${path}/${other.body.id}/finish`)).body
  ).toMatchObject({ error: "already_added" })

  for (let sent = 2; sent < mostDocuments; sent++) {
    expect((await start()).status).toBe(201)
  }
  expect((await start()).body).toMatchObject({ error: "too_many_files" })
})

it("refuses the same file twice, too many, and a full storage", async () => {
  const document = newDocument()
  await add(hr, document)
  const again = () => send(hr, "POST", `${record}/documents`, document)
  expect(await again()).toMatchObject({
    status: 409,
    body: { error: "already_added" },
  })

  for (let one = 1; one < mostDocuments; one++) await add(hr)
  const next = () => send(hr, "POST", `${record}/documents`, newDocument())
  expect((await next()).body).toMatchObject({ error: "too_many_files" })

  const [first] = (await listed(hr))!
  await remove(hr, first.id)
  // Removed files still take space until they are deleted.
  await db
    .update(files)
    .set({ size: 2_000_000_000 })
    .where(eq(files.id, first.id))
  expect((await next()).status).toBe(201)
  const [second, third] = (await listed(hr))!
  for (const { id } of [second, third]) {
    await db.update(files).set({ size: 2_000_000_000 }).where(eq(files.id, id))
    await remove(hr, id)
  }
  expect((await next()).body).toMatchObject({ error: "storage_full" })
})
