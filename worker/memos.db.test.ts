import { and, desc, eq, isNotNull, isNull, like, sql } from "drizzle-orm"
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest"

import { addSampleData, sampleSignIn, testIdentify } from "../db/sample-data"

import {
  designations,
  emails,
  employees,
  files,
  jobHistory,
  memoMarks,
  memos,
  memoSteps,
  news,
  signatures,
  signInTries,
  statusHistory,
  users,
} from "../db/schema"
import { freshDatabase } from "../db/test-database"
import type { Me } from "../shared/employees"
import { encryptedSize, type Upload } from "../shared/files"
import { addDays } from "../shared/leave-days"
import type {
  MemoDetails,
  MemoDraft,
  MemoMark,
  MemoSummary,
  OwnSignature,
} from "../shared/memos"
import { officeToday } from "../shared/today"
import { createApp } from "./app"
import type { AuthService } from "./auth-service"
import type { FileStore } from "./file-store"
import { handOverMemos } from "./memo-handover"
import { emailMornings } from "./morning-email"

const { db, close } = await freshDatabase()
afterAll(close)
beforeAll(async () => {
  await addSampleData(db)
  // Nobody gets emails at the usual made-up addresses.
  await db.update(users).set({
    email: sql`replace(${users.email}, '@example.com', '@office.example')`,
  })
  for (const person of [writer, first, second, other]) await sign(person)
})
beforeEach(async () => {
  await db.delete(emails)
  await db.delete(signInTries)
})

const password = "made-up password"
let sessions = 0
const refuse = () => Promise.reject(new Error("Not part of this test"))
const auth: AuthService = {
  createAccount: refuse,
  sendCode: refuse,
  setPassword: refuse,
  find: refuse,
  signOutElsewhere: refuse,
  signIn: (email, given) => {
    if (given !== password) return Promise.resolve(null)
    sessions++
    const id = email.replace(/^person(\d+)@.*$/, "sample-$1")
    const person = { id, email, emailVerified: true, signedInAt: new Date() }
    return Promise.resolve({ token: id, person })
  },
  signOut: () => {
    sessions--
    return Promise.resolve()
  },
}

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
  connectAuth: () => auth,
  identify: testIdentify,
  openDatabase: () => Promise.resolve({ db, close: () => Promise.resolve() }),
  fileStore,
})

/** Is HR, and manages 2, 5 and 8. */
const hr = 1
const second = 2
const writer = 3
const first = 4
/** The writer's manager. */
const manager = 5
const admin = 6
const gone = 7
const other = 8
const code = (person: number) => `NZ-000${person}`
const today = officeToday()

async function send<T = unknown>(
  person: number,
  method: string,
  path: string,
  body?: unknown
) {
  const isPicture = body instanceof Uint8Array
  const response = await app.request(
    `/api${path}`,
    {
      method,
      headers: {
        "Content-Type": isPicture ? "image/png" : "application/json",
        "Test-Sign-In": sampleSignIn(person),
      },
      body:
        body === undefined
          ? undefined
          : isPicture
            ? (body as Uint8Array<ArrayBuffer>)
            : JSON.stringify(body),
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

const pngOf = (person: number) =>
  new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, person])
const sign = async (person: number) =>
  expect((await send(person, "PUT", "/signature", pngOf(person))).status).toBe(
    204
  )

const box = (page = 1) => ({ page, x: 0.1, y: 0.8, width: 0.2, height: 0.07 })
const draftFor = (
  approvers: number[],
  changes: Partial<MemoDraft> = {}
): MemoDraft => ({
  subject: "Two sample printers",
  note: null,
  kind: "sign",
  box: box(),
  approvers: approvers.map((person) => ({
    person: code(person),
    box: box(),
  })),
  copied: [],
  ...changes,
})

const word =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
let count = 0
const about = {
  word: () => ({ name: "Memo.docx", type: word }),
  pdf: () => ({ name: "Memo.pdf", type: "application/pdf", pages: 2 }),
  attachment: () => ({ name: "Offer.pdf", type: "application/pdf" }),
}

async function add(person: number, id: string, kind: keyof typeof about) {
  const { status, body } = await send<Upload>(
    person,
    "POST",
    `/memos/${id}/${kind}`,
    {
      ...about[kind](),
      size: 1000,
      fingerprint: String(++count).padStart(64, "0"),
    }
  )
  expect(status).toBe(201)
  stored.set(body.id, encryptedSize(1000))
  const path = `/memos/${id}/${kind}/${body.id}/finish`
  expect((await send(person, "POST", path)).status).toBe(204)
  return body.id
}

const read = async (person: number, id: string) =>
  (await send<MemoDetails>(person, "GET", `/memos/${id}`)).body
const canRead = async (person: number, id: string) =>
  (await send(person, "GET", `/memos/${id}`)).status === 200
const listOf = async (person: number) =>
  (await send<MemoSummary[]>(person, "GET", "/memos")).body
const waitsUnderBell = async (person: number, id: string) =>
  (await send<MemoSummary[]>(person, "GET", "/memos/waiting")).body.some(
    (memo) => memo.id === id
  )

async function prepare(approvers: number[], changes: Partial<MemoDraft> = {}) {
  const { status, body } = await send<{ id: string }>(
    writer,
    "POST",
    "/memos",
    draftFor(approvers, changes)
  )
  expect(status).toBe(201)
  await add(writer, body.id, "word")
  await add(writer, body.id, "pdf")
  return body.id
}
const publish = (id: string, person = writer) =>
  send<{ fields: string[] }>(person, "POST", `/memos/${id}/publish`, {
    password,
  })
async function publishNew(
  approvers = [first, second],
  changes: Partial<MemoDraft> = {}
) {
  const id = await prepare(approvers, changes)
  expect((await publish(id)).status).toBe(204)
  return id
}
const latestOf = async (id: string) => {
  const { versions } = await read(writer, id)
  return versions.find(({ publishedAt }) => publishedAt)!.id
}
const signAs = async (
  person: number,
  id: string,
  { version = "", given = password } = {}
) =>
  send<{ error: string }>(person, "POST", `/memos/${id}/sign`, {
    version: version || (await latestOf(id)),
    password: given,
  })
const returnAs = async (person: number, id: string, reason = "Sample reason") =>
  (
    await send(person, "POST", `/memos/${id}/return`, {
      version: await latestOf(id),
      reason,
    })
  ).status
const sentEmails = () =>
  db
    .select({ to: users.email, subject: emails.subject, text: emails.text })
    .from(emails)
    .innerJoin(users, eq(users.id, emails.userId))
    .orderBy(emails.createdAt)
const sentTo = async (person: number) =>
  (await sentEmails()).filter(({ to }) => to.startsWith(`person${person}@`))

it("goes from one signature to the next until it is approved", async () => {
  const id = await publishNew()
  const published = await read(writer, id)
  expect(published).toMatchObject({
    status: "waiting",
    waitsFor: { code: code(first) },
    canTakeBack: true,
    canPrepare: false,
  })
  expect(published.number).toMatch(
    new RegExp(`^NZ/MEMO/${today.slice(0, 4)}/\\d{4}$`)
  )
  expect(published.versions[0].steps.map(({ status }) => status)).toEqual([
    "signed",
    "waiting",
    "later",
  ])

  expect((await signAs(first, id)).status).toBe(204)
  expect(await read(second, id)).toMatchObject({ isMyTurn: true })
  expect((await signAs(second, id)).status).toBe(204)
  expect(await read(writer, id)).toMatchObject({
    status: "approved",
    waitsFor: null,
    canCancel: false,
    canTakeBack: false,
    canReplace: false,
    canMark: false,
  })
  // Nothing happens to it anymore.
  expect(await returnAs(second, id)).toBe(409)
  expect((await send(writer, "POST", `/memos/${id}/take-back`)).status).toBe(
    409
  )
  expect(
    (await send(writer, "POST", `/memos/${id}/cancel`, { reason: null })).status
  ).toBe(409)
  expect(
    (await send(writer, "PUT", `/memos/${id}`, draftFor([first]))).status
  ).toBe(403)
  expect((await send(writer, "DELETE", `/memos/${id}`)).status).toBe(403)
  expect((await read(writer, id)).events.map(({ kind }) => kind)).toEqual([
    "published",
    "signed",
    "signed",
  ])
  // The password was only a question.
  expect(sessions).toBe(0)
})

it("lets only the one whose turn it is sign, with their password", async () => {
  const id = await publishNew()
  for (const person of [writer, second]) {
    expect((await signAs(person, id)).status).toBe(403)
    expect(await returnAs(person, id)).toBe(403)
  }
  // To anyone else, not even HR or an admin, it isn't there.
  for (const person of [hr, admin, manager, other]) {
    expect((await signAs(person, id)).status).toBe(404)
    expect(await returnAs(person, id)).toBe(404)
  }
  expect(await signAs(first, id, { given: "wrong" })).toMatchObject({
    status: 401,
    body: { error: "wrong_password" },
  })
  expect(
    (await signAs(first, id, { version: crypto.randomUUID() })).status
  ).toBe(409)
  expect((await signAs(first, id)).status).toBe(204)
  expect((await signAs(first, id)).status).toBe(403)
  const [step] = await db
    .select()
    .from(memoSteps)
    .where(eq(memoSteps.versionId, await latestOf(id)))
    .orderBy(memoSteps.position)
    .offset(1)
  const [pdf] = await db
    .select()
    .from(files)
    .where(eq(files.id, (await read(first, id)).versions[0].pdf!.id))
  expect(step.signedFingerprint).toBe(pdf.fingerprint)
})

it("stops guessing the password", async () => {
  const id = await publishNew()
  for (let time = 0; time < 5; time++) await signAs(first, id, { given: "no" })
  expect(await signAs(first, id)).toMatchObject({
    status: 429,
    body: { error: "too_many_tries" },
  })
})

it("knows who has started a memo before", async () => {
  const writes = async (person: number) =>
    (await send<Me>(person, "GET", "/me")).body.writesMemos
  await prepare([first])
  expect(await writes(writer)).toBe(true)
  expect(await writes(hr)).toBe(false)
})

it("starts again from the first approver after a return", async () => {
  const id = await publishNew()
  await signAs(first, id)
  expect(await returnAs(second, id, " ")).toBe(422)
  expect(await returnAs(second, id)).toBe(204)

  const returned = await read(writer, id)
  expect(returned).toMatchObject({ status: "returned", canPrepare: true })
  expect(returned.versions).toMatchObject([
    { version: 2, publishedAt: null, outcome: null },
    { version: 1, outcome: "returned" },
  ])
  // It starts with the same people, places and files.
  const [next, last] = returned.versions
  expect(next.steps.map(({ person, box }) => ({ person, box }))).toEqual(
    last.steps.map(({ person, box }) => ({ person, box }))
  )
  expect(next.word?.id).toBe(last.word?.id)
  // Others don't see that a version is being prepared.
  expect((await read(first, id)).versions).toHaveLength(1)

  // It has to say what changed.
  expect((await publish(id)).body.fields).toEqual(["note"])
  const draft = draftFor([first, second], { note: "A sample change" })
  await send(writer, "PUT", `/memos/${id}`, draft)
  await add(writer, id, "word")
  // The PDF was of the other Word file.
  expect((await publish(id)).body.fields).toEqual(["pdf"])
  await add(writer, id, "pdf")
  expect((await publish(id)).status).toBe(204)

  const again = await read(first, id)
  expect(again).toMatchObject({ status: "waiting", isMyTurn: true, version: 2 })
  expect(again.versions[1].steps.map(({ status }) => status)).toEqual([
    "signed",
    "signed",
    "returned",
  ])
  expect(again.number).toBe(returned.number)
})

it("keeps a file for as long as a version has it", async () => {
  const id = await prepare([first])
  const attachment = await add(writer, id, "attachment")
  const isThere = async () =>
    (await db.$count(
      files,
      and(eq(files.id, attachment), isNull(files.removedAt))
    )) === 1
  await publish(id)
  await returnAs(first, id)
  const path = `/memos/${id}/attachment/${attachment}`
  expect((await send(writer, "DELETE", path)).status).toBe(204)
  expect(await isThere()).toBe(true)
  expect(
    (await read(writer, id)).versions.map((one) => one.attachments.length)
  ).toEqual([0, 1])

  const draft = await prepare([first])
  const own = await add(writer, draft, "attachment")
  expect((await send(writer, "DELETE", `/memos/${draft}`)).status).toBe(204)
  const [removed] = await db.select().from(files).where(eq(files.id, own))
  expect(removed.removedAt).not.toBeNull()
  expect(await canRead(writer, draft)).toBe(false)
})

it("is seen only by those who have to do with it", async () => {
  const everyone = [hr, second, writer, first, manager, admin, other]
  const readers = async (id: string) => {
    const seen: number[] = []
    for (const person of everyone) {
      const isListed = (await listOf(person)).some((memo) => memo.id === id)
      expect(isListed).toBe(await canRead(person, id))
      if (isListed) seen.push(person)
    }
    return seen
  }
  const id = await prepare([first, second], { copied: [code(other)] })
  expect(await readers(id)).toEqual([writer])
  await publish(id)
  expect(await readers(id)).toEqual([second, writer, first])
  await signAs(first, id)

  // Whoever answered keeps it, also when the next version isn't for them.
  await returnAs(second, id)
  await send(
    writer,
    "PUT",
    `/memos/${id}`,
    draftFor([hr], { note: "Changed", copied: [code(other)] })
  )
  expect(await readers(id)).toEqual([second, writer, first])
  await publish(id)
  expect(await readers(id)).toEqual([hr, second, writer, first])
  await sign(hr)
  expect((await signAs(hr, id)).status).toBe(204)
  expect(await readers(id)).toEqual([hr, second, writer, first, other])

  // A copy is only the approved version, without the review.
  const copy = await read(other, id)
  expect(copy.versions.map(({ version }) => version)).toEqual([2])
  expect(copy.events.every(({ version }) => version === 2)).toBe(true)
  expect(copy).toMatchObject({ canReview: false, canMark: false })
  expect((await send(other, "GET", `/memos/${id}/marks`)).status).toBe(403)
})

it("gives the files only to its readers, and Word to its writer", async () => {
  const id = await publishNew([first])
  const { versions } = await read(writer, id)
  const open = async (person: number, file: string) =>
    (await send(person, "POST", `/memos/${id}/files/${file}/open`)).status
  const [{ word: wordFile, pdf }] = versions
  expect(await open(writer, wordFile!.id)).toBe(200)
  expect(await open(first, pdf!.id)).toBe(200)
  expect(await open(first, wordFile!.id)).toBe(404)
  expect((await read(first, id)).versions[0].word).toBeNull()
  for (const person of [hr, admin, manager, second]) {
    expect(await open(person, pdf!.id)).toBe(404)
    expect(
      (await send(person, "GET", `/memos/${id}/signatures/${versions[0].id}`))
        .status
    ).toBe(404)
  }
  // Not through another memo either.
  const own = await publishNew([second])
  expect(
    (await send(second, "POST", `/memos/${own}/files/${pdf!.id}/open`)).status
  ).toBe(404)
  // Nothing can be added once it is published.
  const added = await send(writer, "POST", `/memos/${id}/attachment`, {
    ...about.attachment(),
    size: 1000,
    fingerprint: "f".repeat(64),
  })
  expect(added.status).toBe(403)
})

it("is only published when it is complete", async () => {
  const { body } = await send<{ id: string }>(
    writer,
    "POST",
    "/memos",
    draftFor([], { box: null, subject: " " })
  )
  expect((await publish(body.id)).body.fields).toEqual([
    "subject",
    "word",
    "pdf",
    "approvers",
  ])
  const id = await prepare([first], { box: null })
  expect((await publish(id)).body.fields).toEqual(["boxes"])
  // The PDF has two pages.
  await send(writer, "PUT", `/memos/${id}`, draftFor([first], { box: box(3) }))
  expect((await publish(id)).body.fields).toEqual(["boxes"])
  await send(writer, "PUT", `/memos/${id}`, draftFor([first]))
  // Only its writer can publish or change it.
  for (const person of [first, hr, admin]) {
    expect((await publish(id, person)).status).toBe(404)
    expect(
      (await send(person, "PUT", `/memos/${id}`, draftFor([first]))).status
    ).toBe(404)
  }
  expect((await publish(id)).status).toBe(204)
})

it("asks only people with a login, once each, and never the writer", async () => {
  const save = async (approvers: number[]) =>
    (await send(writer, "POST", "/memos", draftFor(approvers))).status
  expect(await save([first, first])).toBe(422)
  expect(await save([writer])).toBe(422)
  expect(await save([gone])).toBe(422)
  const { body } = await send<{ code: string }[]>(
    writer,
    "GET",
    "/memos/people"
  )
  const codes = body.map((person) => person.code)
  expect(codes).toContain(code(first))
  expect(codes).not.toContain(code(gone))
  expect(codes).not.toContain(code(writer))
})

it("can be taken back until someone answers, and cancelled", async () => {
  const id = await publishNew()
  expect((await send(first, "POST", `/memos/${id}/take-back`)).status).toBe(403)
  expect((await send(writer, "POST", `/memos/${id}/take-back`)).status).toBe(
    204
  )
  expect(await read(writer, id)).toMatchObject({
    status: "taken_back",
    canPrepare: true,
  })
  expect((await signAs(first, id)).status).toBe(409)
  await send(
    writer,
    "PUT",
    `/memos/${id}`,
    draftFor([first, second], { note: "Again" })
  )
  await publish(id)
  await signAs(first, id)
  expect((await send(writer, "POST", `/memos/${id}/take-back`)).status).toBe(
    409
  )
  const cancel = (person: number) =>
    send(person, "POST", `/memos/${id}/cancel`, { reason: null })
  expect((await cancel(second)).status).toBe(403)
  expect((await cancel(writer)).status).toBe(204)
  expect(await read(second, id)).toMatchObject({ status: "cancelled" })
  expect((await signAs(second, id)).status).toBe(409)
})

it("gives every number only once", async () => {
  const ids = [await prepare([first]), await prepare([first])]
  await Promise.all(ids.map((id) => publish(id)))
  const numbers = await Promise.all(
    ids.map(async (id) => (await read(writer, id)).number)
  )
  expect(new Set(numbers).size).toBe(2)
  const [{ last }] = await db
    .select({ last: sql<string>`max(${memos.number})` })
    .from(memos)
  await send(writer, "POST", `/memos/${ids[1]}/cancel`, { reason: null })
  const next = await read(writer, await publishNew([first]))
  expect(next.number! > last).toBe(true)
})

it("lets someone else sign instead", async () => {
  const id = await publishNew()
  const { versions } = await read(writer, id)
  const [, step, later] = versions[0].steps
  const replace = async (person: number, stepId: string, to: number) =>
    (
      await send(person, "POST", `/memos/${id}/replace`, {
        step: stepId,
        person: code(to),
        reason: "Sample reason",
      })
    ).status
  expect(await replace(first, step.id, other)).toBe(403)
  expect(await replace(writer, step.id, second)).toBe(422)
  expect(await replace(writer, step.id, writer)).toBe(422)
  expect(await replace(writer, step.id, other)).toBe(204)
  expect(await canRead(first, id)).toBe(false)
  expect((await signAs(first, id)).status).toBe(404)
  expect((await signAs(other, id)).status).toBe(204)
  expect(await replace(writer, step.id, first)).toBe(409)
  expect(await replace(writer, later.id, first)).toBe(204)
  expect((await read(writer, id)).events.at(-1)).toMatchObject({
    kind: "replaced",
    from: { code: code(second) },
    to: { code: code(first) },
    message: "Sample reason",
  })
})

const mark = async (person: number, id: string, isShared: boolean) =>
  send<{ id: string }>(person, "POST", `/memos/${id}/marks`, {
    version: await latestOf(id),
    page: 1,
    shape: { kind: "comment", spot: { x: 0.5, y: 0.5 } },
    text: "Sample comment",
    isShared,
  })
const marksOf = async (person: number, id: string) =>
  (await send<MemoMark[]>(person, "GET", `/memos/${id}/marks`)).body

it("keeps private marks from everyone else", async () => {
  const id = await publishNew()
  const secret = (await mark(first, id, false)).body.id
  await mark(second, id, true)
  expect(await marksOf(first, id)).toHaveLength(2)
  for (const person of [writer, second]) {
    expect(await marksOf(person, id)).toMatchObject([{ number: 1 }])
    const path = `/memos/${id}/marks/${secret}`
    expect((await send(person, "DELETE", path)).status).toBe(404)
    expect((await send(person, "POST", `${path}/share`)).status).toBe(404)
    expect(
      (await send(person, "POST", `${path}/replies`, { text: "Hello" })).status
    ).toBe(404)
    expect(
      (await send(person, "POST", `${path}/resolve`, { isResolved: true }))
        .status
    ).toBe(404)
  }
  // Nor does anything else tell that it is there.
  expect(await waitsUnderBell(writer, id)).toBe(true)
  const { readAt } = await read(writer, id)
  await send(writer, "POST", `/memos/${id}/seen`, { until: readAt })
  await mark(first, id, false)
  expect(await waitsUnderBell(writer, id)).toBe(false)

  const path = `/memos/${id}/marks/${secret}`
  expect((await send(first, "POST", `${path}/share`)).status).toBe(204)
  expect(await marksOf(writer, id)).toMatchObject([
    { id: secret, number: 2 },
    { number: 1 },
  ])
  const own = (await mark(first, id, false)).body.id
  expect(
    (await send(first, "DELETE", `/memos/${id}/marks/${own}`)).status
  ).toBe(204)
})

it("lets people correct a shared mark until someone answers it", async () => {
  const id = await publishNew([first, second])
  const { id: markId } = (await mark(first, id, true)).body
  const path = `/memos/${id}/marks/${markId}`
  const change = async (person: number, text: string | null) =>
    (await send(person, "PUT", path, { text })).status

  expect(await change(first, "Corrected comment")).toBe(204)
  expect(await marksOf(writer, id)).toMatchObject([
    { text: "Corrected comment", canChange: false },
  ])
  expect(await marksOf(first, id)).toMatchObject([{ canChange: true }])
  // A comment without words says nothing.
  expect(await change(first, null)).toBe(422)
  // Nobody else can, not even the memo's writer.
  for (const person of [writer, second]) {
    expect(await change(person, "Not mine")).toBe(403)
    expect((await send(person, "DELETE", path)).status).toBe(403)
    expect((await send(person, "POST", `${path}/unshare`)).status).toBe(403)
  }
  expect((await send(first, "POST", `${path}/unshare`)).status).toBe(204)
  expect(await marksOf(writer, id)).toEqual([])
  expect(await change(second, "Not mine")).toBe(404)
  await send(first, "POST", `${path}/share`)

  // Marked as done, it stays, unless someone opens it again.
  await send(writer, "POST", `${path}/resolve`, { isResolved: true })
  expect(await change(first, "Too late")).toBe(409)
  await send(writer, "POST", `${path}/resolve`, { isResolved: false })
  expect(await change(first, "In time")).toBe(204)

  await send(writer, "POST", `${path}/replies`, { text: "Sample answer" })
  expect(await marksOf(first, id)).toMatchObject([{ canChange: false }])
  expect(await change(first, "Too late")).toBe(409)
  expect((await send(first, "POST", `${path}/unshare`)).status).toBe(409)
  expect((await send(first, "DELETE", path)).status).toBe(409)

  const last = (await mark(first, id, true)).body.id
  const lastPath = `/memos/${id}/marks/${last}`
  await signAs(first, id)
  await signAs(second, id)
  expect((await send(first, "DELETE", lastPath)).status).toBe(403)
})

it("goes back without a reason only if a comment says it", async () => {
  const id = await publishNew([first, second])
  // Neither a private one nor that of someone else is a reason.
  await mark(first, id, false)
  await mark(second, id, true)
  expect(await returnAs(first, id, "")).toBe(422)
  const { id: markId } = (await mark(first, id, true)).body
  expect(await returnAs(first, id, "")).toBe(204)
  expect((await read(writer, id)).versions[1].steps[1]).toMatchObject({
    status: "returned",
    reason: null,
  })
  // It is the only reason now, so it stays.
  const path = `/memos/${id}/marks/${markId}`
  expect((await send(first, "DELETE", path)).status).toBe(409)
  expect((await send(first, "PUT", path, { text: "Other" })).status).toBe(409)
})

it("keeps the designation that someone had when they signed", async () => {
  const [{ id: person }] = await db
    .select({ id: employees.id })
    .from(employees)
    .where(eq(employees.code, code(first)))
  const [job] = await db
    .select()
    .from(jobHistory)
    .where(eq(jobHistory.employeeId, person))
    .orderBy(desc(jobHistory.effectiveFrom))
    .limit(1)
  const [before] = await db
    .select()
    .from(designations)
    .where(eq(designations.id, job.designationId))
  const signed = await publishNew([first, second])
  await signAs(first, signed)
  // In the office it was already the next day.
  await db
    .update(memoSteps)
    .set({ signedAt: new Date(`${addDays(today, -2)}T19:00:00Z`) })
    .where(and(eq(memoSteps.employeeId, person), isNotNull(memoSteps.signedAt)))
  const waiting = await publishNew([first])
  const [next] = await db
    .insert(designations)
    .values({ name: "Made-up promotion" })
    .returning()
  const titleIn = async (id: string) =>
    (await read(writer, id)).versions[0].steps[1].designation
  const promote = (effectiveFrom: string) =>
    db
      .insert(jobHistory)
      .values({
        ...job,
        id: undefined,
        createdAt: undefined,
        effectiveFrom,
        designationId: next.id,
      })
      .returning({ id: jobHistory.id })
  const remove = (id: string) =>
    db.delete(jobHistory).where(eq(jobHistory.id, id))

  const [late] = await promote(today)
  expect(await titleIn(signed)).toBe(before.name)
  expect(await titleIn(waiting)).toBe(next.name)
  await remove(late.id)
  const [early] = await promote(addDays(today, -1))
  expect(await titleIn(signed)).toBe(next.name)
  await remove(early.id)
})

it("offers the people who signed the last memo", async () => {
  const last = async (person: number) =>
    (await send<string[]>(person, "GET", "/memos/last-signers")).body
  expect(await last(other)).toEqual([])
  await publishNew([second, first])
  // One that was never published doesn't count.
  await prepare([manager])
  expect(await last(writer)).toEqual([second, first].map(code))
  const login = like(users.email, `person${second}@%`)
  await db.update(users).set({ disabledAt: new Date() }).where(login)
  const able = await last(writer)
  await db.update(users).set({ disabledAt: null }).where(login)
  expect(able).toEqual([code(first)])
})

it("lets everyone in the review answer, until it is approved", async () => {
  const id = await publishNew([first, second])
  const { id: markId } = (await mark(second, id, true)).body
  const path = `/memos/${id}/marks/${markId}`
  expect(
    (await send(first, "POST", `${path}/replies`, { text: "Sample" })).status
  ).toBe(204)
  expect(
    (await send(writer, "POST", `${path}/resolve`, { isResolved: true })).status
  ).toBe(204)
  expect(await marksOf(second, id)).toMatchObject([
    { resolved: { by: { code: code(writer) } }, replies: [{ text: "Sample" }] },
  ])
  // HR, an admin and the writer's manager have no part in it.
  for (const person of [hr, admin, manager]) {
    expect((await mark(person, id, true)).status).toBe(404)
    expect((await send(person, "GET", `/memos/${id}/marks`)).status).toBe(404)
  }
  await signAs(first, id)
  await signAs(second, id)
  expect((await mark(second, id, true)).status).toBe(403)
  expect(
    (await send(first, "POST", `${path}/replies`, { text: "Late" })).status
  ).toBe(403)
  expect(await marksOf(second, id)).toHaveLength(1)
})

it("sends few emails, and none says what it is about", async () => {
  const id = await publishNew([first, second])
  expect(await sentTo(first)).toHaveLength(1)
  expect(await sentTo(second)).toHaveLength(0)
  await signAs(first, id)
  expect(await sentTo(second)).toHaveLength(1)
  await mark(second, id, true)
  // Comments wait for the morning, and nothing else happened for the writer.
  expect(await sentTo(writer)).toHaveLength(0)
  await returnAs(second, id)
  expect((await sentTo(writer)).map(({ subject }) => subject)).toEqual([
    "Babul Example returned your memo",
  ])
  for (const { subject, text } of await sentEmails()) {
    expect(subject + text).not.toMatch(/printer|comment"|Sample reason/)
  }
})

it("sends no answers to a writer who switched them off", async () => {
  const them = eq(users.authUserId, sampleSignIn(writer))
  await db.update(users).set({ wantsMemos: false }).where(them)
  const id = await publishNew([first])
  await signAs(first, id)
  await db.update(users).set({ wantsMemos: true }).where(them)
  expect(await sentTo(first)).toHaveLength(1)
  expect(await sentTo(writer)).toHaveLength(0)
})

it("tells everyone in a memo what happened to it", async () => {
  const told = async () => {
    const rows = await db
      .select({ to: users.email, kind: news.kind })
      .from(news)
      .innerJoin(users, eq(users.id, news.userId))
      .where(isNull(news.readAt))
      .orderBy(news.id)
    await db.delete(news)
    return rows.map(({ to, kind }) => `${to.split("@")[0]} ${kind}`).sort()
  }
  await db.delete(news)
  const id = await publishNew([first, second], { copied: [code(other)] })
  expect(await told()).toEqual([`person${first} memo_turn`])
  await signAs(first, id)
  expect(await told()).toEqual([
    `person${second} memo_turn`,
    `person${writer} memo_signed`,
  ])
  await mark(second, id, true)
  expect(await told()).toEqual([
    `person${writer} memo_comment`,
    `person${first} memo_reply`,
  ])
  // A private mark is nobody else's.
  await mark(second, id, false)
  expect(await told()).toEqual([])
  await signAs(second, id)
  // What it is about is only in the detail, which never goes into an email.
  for (const { text, detail } of await db.select().from(news)) {
    expect(text).not.toContain("printer")
    expect(detail).toBe("Two sample printers")
  }
  expect(await told()).toEqual([
    `person${writer} memo_approved`,
    `person${other} memo_copy`,
  ])

  const back = await publishNew([first, second])
  await signAs(first, back)
  await db.delete(news)
  await returnAs(second, back)
  expect(await told()).toEqual([`person${writer} memo_returned`])
})

it("reminds whoever signs next once for each version", async () => {
  /** Sunday 7 March 2027, 10 AM at the office. */
  const markAsked = () => {
    const at = new Date("2027-03-07T04:00:00Z")
    return db.update(news).set({ at, summedAt: at })
  }
  const reminders = async (date: string) => {
    await db.delete(emails)
    const now = new Date(`${date}T00:10:00Z`)
    await emailMornings(db, date, { most: 90 }, now)
    return (await sentEmails()).map(
      ({ to, text }) => `${to.split("@")[0]}: ${text}`
    )
  }
  await db.delete(news)

  const id = await publishNew([first, second])
  await markAsked()
  expect(await reminders("2027-03-09")).toEqual([])
  const once = [
    `person${first}: Champa Testwala asks you to sign a memo, and has waited for you for more than 2 working days.`,
  ]
  expect(await reminders("2027-03-10")).toEqual(once)
  expect(await reminders("2027-03-11")).toEqual([])

  // Whoever returned it is only asked again with the next version.
  await returnAs(first, id)
  await db.update(news).set({ remindedAt: null })
  await markAsked()
  expect(await reminders("2027-03-10")).toEqual([])
  await add(writer, id, "word")
  await add(writer, id, "pdf")
  const again = draftFor([first, second], { note: "Changed" })
  await send(writer, "PUT", `/memos/${id}`, again)
  expect((await publish(id)).status).toBe(204)
  await markAsked()
  expect(await reminders("2027-03-10")).toEqual(once)

  await signAs(first, id)
  await markAsked()
  expect(await reminders("2027-03-10")).toEqual([
    once[0].replace(`person${first}`, `person${second}`),
  ])
})

it("shows under the bell what someone has to do", async () => {
  const id = await publishNew([first, second], { copied: [code(other)] })
  expect(await waitsUnderBell(first, id)).toBe(true)
  expect(await waitsUnderBell(second, id)).toBe(false)
  await signAs(first, id)
  expect(await waitsUnderBell(first, id)).toBe(false)
  expect(await waitsUnderBell(second, id)).toBe(true)
  await signAs(second, id)
  for (const person of [writer, other]) {
    expect(await waitsUnderBell(person, id)).toBe(true)
    const { readAt } = await read(person, id)
    await send(person, "POST", `/memos/${id}/seen`, { until: readAt })
    expect(await waitsUnderBell(person, id)).toBe(false)
  }
  expect((await read(writer, id)).events.at(-1)).toMatchObject({
    kind: "opened",
    by: { code: code(other) },
  })
})

it("keeps a signature to its owner, and in old memos", async () => {
  const own = async (person: number) =>
    (await send<OwnSignature | null>(person, "GET", "/signature")).body
  expect((await own(first))?.image).toMatch(/^data:image\/png;base64,/)
  expect(await own(admin)).toBeNull()
  expect(
    (await send(admin, "PUT", "/signature", new Uint8Array([1, 2, 3]))).status
  ).toBe(422)

  const id = await publishNew([first])
  await signAs(first, id)
  const version = await latestOf(id)
  const before = await send(second, "GET", `/memos/${id}/signatures/${version}`)
  expect(before.status).toBe(404)
  const path = `/memos/${id}/signatures/${version}`
  const signed = (await send(writer, "GET", path)).body
  expect(Object.values(signed as object)).toHaveLength(2)
  await send(first, "PUT", "/signature", pngOf(99))
  expect((await send(writer, "GET", path)).body).toEqual(signed)
  // It isn't readable in the database.
  const [row] = await db
    .select()
    .from(signatures)
    .orderBy(desc(signatures.createdAt))
    .limit(1)
  expect(Buffer.from(row.imageEncrypted).toString("latin1")).not.toContain(
    "PNG"
  )

  await send(first, "DELETE", "/signature")
  const next = await publishNew([first])
  expect(await signAs(first, next)).toMatchObject({
    status: 422,
    body: { fields: ["signature"] },
  })
  await sign(first)
})

it("goes on when someone leaves", async () => {
  const leave = async (person: number) => {
    const [{ id }] = await db
      .select({ id: employees.id })
      .from(employees)
      .where(eq(employees.code, code(person)))
    await db.insert(statusHistory).values({
      employeeId: id,
      effectiveFrom: addDays(today, -1),
      status: "left",
      leavingReason: "Sample reason",
    })
    return () =>
      db
        .delete(statusHistory)
        .where(
          and(
            eq(statusHistory.employeeId, id),
            eq(statusHistory.effectiveFrom, addDays(today, -1))
          )
        )
  }
  const stuck = await publishNew([first])
  await db.delete(emails)
  const comeBack = await leave(first)
  await handOverMemos(db, today)
  await handOverMemos(db, today)
  const told = and(eq(news.kind, "memo_moved"), like(news.path, `%${stuck}`))
  expect(await db.$count(news, told)).toBe(1)
  expect(await read(writer, stuck)).toMatchObject({ needsOther: true })
  expect(await waitsUnderBell(writer, stuck)).toBe(true)
  await comeBack()

  const returned = await publishNew([manager, second])
  await sign(manager)
  await returnAs(manager, returned)
  const waiting = await publishNew([second])
  const back = await leave(writer)
  await handOverMemos(db, today)
  // The manager decides about it now, and doesn't approve their own memo.
  const details = await read(manager, returned)
  expect(details).toMatchObject({ isMine: true, canPrepare: true })
  expect(details.versions[0].steps.map(({ person }) => person.code)).toEqual([
    code(manager),
    code(second),
  ])
  expect(details.events.at(-1)).toMatchObject({ kind: "handed_over" })
  // The other one goes on without its writer.
  expect(await canRead(manager, waiting)).toBe(false)
  expect(await read(second, waiting)).toMatchObject({ isMyTurn: true })
  await back()
})

it("never lets a mark of one memo be changed through another", async () => {
  const one = await publishNew([first])
  const two = await publishNew([first])
  const { id } = (await mark(first, one, true)).body
  expect(
    (
      await send(first, "POST", `/memos/${two}/marks/${id}/replies`, {
        text: "Hello",
      })
    ).status
  ).toBe(404)
  expect(await db.$count(memoMarks, eq(memoMarks.id, id))).toBe(1)
})
