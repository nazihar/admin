import { sql } from "drizzle-orm"

import { addSampleData, sampleSignIn, testIdentify } from "../db/sample-data"
import { users } from "../db/schema"
import { freshDatabase } from "../db/test-database"
import { encryptFile, fingerprintOf } from "../shared/file-encryption"
import type { Upload } from "../shared/files"
import type { MemoDraft } from "../shared/memos"
import { createApp } from "./app"
import type { AuthService } from "./auth-service"
import type { FileStore } from "./file-store"

// What tests of memos need: made-up people who can sign, files that are kept
// in memory, and the whole app to ask.

export const { db, close } = await freshDatabase()

export const writer = 3
export const first = 4
export const second = 2
export const admin = 6
export const other = 8
export const code = (person: number) => `NZ-000${person}`

export const password = "made-up password"
const refuse = () => Promise.reject(new Error("Not part of this test"))
const auth: AuthService = {
  createAccount: refuse,
  sendCode: refuse,
  setPassword: refuse,
  find: refuse,
  signOutElsewhere: refuse,
  signIn: (email) => {
    const id = email.replace(/^person(\d+)@.*$/, "sample-$1")
    const person = { id, email, emailVerified: true, signedInAt: new Date() }
    return Promise.resolve({ token: id, person })
  },
  signOut: () => Promise.resolve(),
}
/** What the storage has, encrypted, by the ID of the file. */
export const stored = new Map<string, ArrayBuffer>()
export const fileStore: FileStore = {
  uploadAddress: (id) => Promise.resolve(`https://files.example/${id}`),
  openAddress: (id) => Promise.resolve(`https://files.example/${id}`),
  sizeOf: (id) => Promise.resolve(stored.get(id)?.byteLength ?? null),
  read: (id) => Promise.resolve(stored.get(id)!),
  write: (id, { buffer }) => Promise.resolve(void stored.set(id, buffer)),
  remove: (id) => Promise.resolve(void stored.delete(id)),
}
const app = createApp({
  connectAuth: () => auth,
  identify: testIdentify,
  openDatabase: () => Promise.resolve({ db, close: () => Promise.resolve() }),
  fileStore,
})

/** As anyone, also as Word. */
export const ask = (path: string, init: RequestInit) =>
  app.request(path, init, {
    APP_ENV: "test",
    ID_ENCRYPTION_KEY: "made-up key for tests, long enough to be accepted",
  })

export async function send<T = { id: string }>(
  person: number,
  method: string,
  path: string,
  body?: unknown
) {
  const isPicture = body instanceof Uint8Array
  const response = await ask(`/api${path}`, {
    method,
    headers: {
      "Content-Type": isPicture ? "image/png" : "application/json",
      "Test-Sign-In": sampleSignIn(person),
    },
    body: isPicture
      ? (body as Uint8Array<ArrayBuffer>)
      : body && JSON.stringify(body),
  } as RequestInit)
  const text = await response.text()
  return {
    status: response.status,
    body: (text ? JSON.parse(text) : null) as T,
  }
}

export const box = { page: 1, x: 0.1, y: 0.8, width: 0.2, height: 0.07 }
export const draftFor = (
  approvers: number[],
  changes: Partial<MemoDraft> = {}
): MemoDraft => ({
  subject: "Office rent for (month)",
  note: null,
  kind: "sign",
  role: "Prepared by",
  box,
  approvers: approvers.map((person) => ({
    person: code(person),
    role: "Approved by",
    box,
  })),
  copied: [],
  ...changes,
})

let count = 0
const word =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
const about = {
  word: { name: "Memo.docx", type: word },
  pdf: { name: "Memo.pdf", type: "application/pdf", pages: 2 },
  attachment: { name: "Offer.pdf", type: "application/pdf" },
}
/** Every file has content of its own. */
export const newContent = () =>
  new TextEncoder().encode(`PK made-up file ${++count}`).buffer

export async function add(
  person: number,
  id: string,
  kind: keyof typeof about,
  finish?: unknown
) {
  const path = `/memos/${id}/${kind}`
  const content = newContent()
  const { status, body } = await send<Upload>(person, "POST", path, {
    ...about[kind],
    size: content.byteLength,
    fingerprint: await fingerprintOf(content),
  })
  if (status !== 201) throw new Error(`Not added: ${status}`)
  const { buffer } = await encryptFile(body.key, content)
  stored.set(body.id, buffer)
  await send(person, "POST", `${path}/${body.id}/finish`, finish)
  return body.id
}

/** Nobody gets emails at the usual made-up addresses. */
export async function prepareMemoTests() {
  await addSampleData(db)
  await db.update(users).set({
    email: sql`replace(${users.email}, '@example.com', '@office.example')`,
  })
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  for (const person of [writer, first, second, admin]) {
    const picture = new Uint8Array([...png, person])
    await send(person, "PUT", "/signature", picture)
  }
}
