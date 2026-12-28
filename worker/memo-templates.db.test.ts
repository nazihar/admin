import { and, eq, isNull, sql } from "drizzle-orm"
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest"

import { addSampleData, sampleSignIn, testIdentify } from "../db/sample-data"
import {
  activityLog,
  employees,
  files,
  memos,
  statusHistory,
  users,
} from "../db/schema"
import { freshDatabase } from "../db/test-database"
import { encryptedSize, type Upload } from "../shared/files"
import { addDays } from "../shared/leave-days"
import type {
  MemoDetails,
  MemoDraft,
  MemoPerson,
  MemoStart,
  MemoSummary,
  MemoTemplates,
} from "../shared/memos"
import { officeToday } from "../shared/today"
import { createApp } from "./app"
import type { AuthService } from "./auth-service"
import type { FileStore } from "./file-store"

const { db, close } = await freshDatabase()
afterAll(close)

const writer = 3
const first = 4
const second = 2
const admin = 6
const other = 8
const code = (person: number) => `NZ-000${person}`

const password = "made-up password"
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
const stored = new Map<string, number>()
const fileStore: FileStore = {
  uploadAddress: (id) => Promise.resolve(`https://files.example/${id}`),
  openAddress: (id) => Promise.resolve(`https://files.example/${id}`),
  sizeOf: (id) => Promise.resolve(stored.get(id) ?? null),
  remove: (id) => Promise.resolve(void stored.delete(id)),
}
const app = createApp({
  connectAuth: () => auth,
  identify: testIdentify,
  openDatabase: () => Promise.resolve({ db, close: () => Promise.resolve() }),
  fileStore,
})

async function send<T = { id: string }>(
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
      body: isPicture
        ? (body as Uint8Array<ArrayBuffer>)
        : body && JSON.stringify(body),
    } as RequestInit,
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

beforeAll(async () => {
  await addSampleData(db)
  await db.update(users).set({
    email: sql`replace(${users.email}, '@example.com', '@office.example')`,
  })
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  for (const person of [writer, first, second, admin]) {
    const picture = new Uint8Array([...png, person])
    expect((await send(person, "PUT", "/signature", picture)).status).toBe(204)
  }
})
beforeEach(async () => {
  for (const { id } of (await templatesFor(admin)).all) {
    await send(admin, "DELETE", `/memo-templates/${id}`)
  }
})

const box = { page: 1, x: 0.1, y: 0.8, width: 0.2, height: 0.07 }
const draftFor = (
  approvers: number[],
  changes: Partial<MemoDraft> = {}
): MemoDraft => ({
  subject: "Office rent for (month)",
  note: null,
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
async function add(person: number, id: string, kind: keyof typeof about) {
  const path = `/memos/${id}/${kind}`
  const { status, body } = await send<Upload>(person, "POST", path, {
    ...about[kind],
    size: 1000,
    fingerprint: String(++count).padStart(64, "0"),
  })
  expect(status).toBe(201)
  stored.set(body.id, encryptedSize(1000))
  await send(person, "POST", `${path}/${body.id}/finish`)
  return body.id
}
const kinds = ["word", "pdf", "attachment"] as const

async function prepareTemplate(approvers = [first, second], changes = {}) {
  const { status, body } = await send(
    admin,
    "POST",
    "/memo-templates/drafts",
    draftFor(approvers, changes)
  )
  expect(status).toBe(201)
  for (const kind of kinds) await add(admin, body.id, kind)
  return body.id
}
const save = (id: string, person = admin) =>
  send<{ error: string; fields: string[] }>(
    person,
    "POST",
    `/memo-templates/drafts/${id}/save`
  )
async function addTemplate(approvers?: number[], changes = {}) {
  expect((await save(await prepareTemplate(approvers, changes))).status).toBe(
    204
  )
  return (await templatesFor(admin)).all[0].id
}
const templatesFor = async (person: number) =>
  (await send<MemoTemplates>(person, "GET", "/memo-templates")).body
const open = async (id: string) =>
  (await send(admin, "POST", `/memo-templates/${id}/draft`)).body.id

const start = (person: number, from: MemoStart["from"], id: string) =>
  send(person, "POST", "/memos/start", { from, id })
const read = async (person: number, id: string) =>
  (await send<MemoDetails>(person, "GET", `/memos/${id}`)).body
const publish = (person: number, id: string) =>
  send(person, "POST", `/memos/${id}/publish`, { password })
const signersOf = ({ versions }: MemoDetails) =>
  versions[0].steps.map(({ person }) => person.code)
const filesOf = ({ versions: [{ word, pdf, attachments }] }: MemoDetails) => ({
  word: word?.id,
  pdf: pdf?.id,
  attachments: attachments.map(({ id }) => id),
})
const isKept = async (fileId: string) =>
  (await db.$count(files, and(eq(files.id, fileId), isNull(files.removedAt)))) >
  0

async function publishNew(copied: number[] = []) {
  const draft = draftFor([first, second], { copied: copied.map(code) })
  const { body } = await send(writer, "POST", "/memos", draft)
  for (const kind of kinds) await add(writer, body.id, kind)
  expect((await publish(writer, body.id)).status).toBe(204)
  return body.id
}

it("lets only admins make, change and remove templates", async () => {
  const id = await addTemplate()
  const draft = await prepareTemplate()
  for (const person of [writer, 1]) {
    const calls = [
      ["POST", "/memo-templates/drafts", draftFor([first])],
      [
        "POST",
        "/memo-templates/drafts/from-memo",
        { memo: id, replaces: null },
      ],
      ["POST", `/memo-templates/drafts/${draft}/save`],
      ["POST", `/memo-templates/${id}/draft`],
      ["DELETE", `/memo-templates/${id}`],
    ] as const
    for (const [method, path, body] of calls) {
      expect((await send(person, method, path, body)).status).toBe(403)
    }
    expect(await templatesFor(person)).toMatchObject({
      all: [{ id }],
      canChange: false,
      ownDraft: null,
    })
    expect((await send(person, "GET", `/memos/${draft}`)).status).not.toBe(200)
  }
  expect(await templatesFor(admin)).toMatchObject({
    canChange: true,
    ownDraft: draft,
  })
  expect((await send(admin, "DELETE", `/memos/${draft}`)).status).toBe(204)
})

it("keeps a template that is being prepared out of the memos", async () => {
  const id = await prepareTemplate()
  expect((await templatesFor(writer)).all).toEqual([])
  const { body } = await send<MemoSummary[]>(admin, "GET", "/memos")
  expect(body.some((memo) => memo.id === id)).toBe(false)
  expect((await read(admin, id)).isTemplate).toBe(true)
  expect((await publish(admin, id)).status).toBe(403)
  await send(admin, "DELETE", `/memos/${id}`)
})

it("says what a template still needs", async () => {
  const { body } = await send(
    admin,
    "POST",
    "/memo-templates/drafts",
    draftFor([], { box: null })
  )
  const { status, body: answer } = await save(body.id)
  expect(status).toBe(422)
  expect(answer.fields.sort()).toEqual(["approvers", "pdf", "word"])
  await send(admin, "DELETE", `/memos/${body.id}`)
})

it("fills in a new memo from a template", async () => {
  const id = await addTemplate([first, second], { copied: [code(other)] })
  const { status, body } = await start(writer, "template", id)
  expect(status).toBe(201)
  const memo = await read(writer, body.id)
  expect(memo).toMatchObject({
    subject: "Office rent for (month)",
    number: null,
    status: "draft",
    isTemplate: false,
    startedFrom: {
      template: "Office rent for (month)",
      memo: null,
      hasSameText: true,
    },
  })
  expect(signersOf(memo)).toEqual([code(writer), code(first), code(second)])
  expect(memo.versions[0].steps.map((step) => step.box)).toEqual([
    box,
    box,
    box,
  ])
  expect(memo.copied.map((person) => person.code)).toEqual([code(other)])
  expect(filesOf(memo).attachments).toHaveLength(1)

  await add(writer, body.id, "word")
  await add(writer, body.id, "pdf")
  expect((await read(writer, body.id)).startedFrom?.hasSameText).toBe(false)
  // The files of the template are still its own.
  const again = await read(first, (await start(first, "template", id)).body.id)
  expect(filesOf(again)).toEqual(filesOf(memo))
  // An approver who writes it can't approve it too.
  expect(signersOf(again)).toEqual([code(first), code(second)])
  expect((await publish(writer, body.id)).status).toBe(204)
})

it("lets the admin be an approver in a template", async () => {
  const { body } = await send<MemoPerson[]>(
    admin,
    "GET",
    "/memo-templates/people"
  )
  expect(body.some((person) => person.code === code(admin))).toBe(true)
  const id = await addTemplate([admin, first])
  const memo = await read(writer, (await start(writer, "template", id)).body.id)
  expect(signersOf(memo)).toEqual([code(writer), code(admin), code(first)])
  // Not in a memo of their own.
  const own = await send(admin, "POST", "/memos", draftFor([admin]))
  expect(own.status).toBe(422)
})

it("changes a template only once it is saved, and no memo made from it", async () => {
  const id = await addTemplate()
  const memo = (await start(writer, "template", id)).body.id
  const before = await read(writer, memo)

  const draft = await open(id)
  await send(
    admin,
    "PUT",
    `/memos/${draft}`,
    draftFor([second], { subject: "Rent" })
  )
  const newWord = await add(admin, draft, "word")
  await add(admin, draft, "pdf")
  expect((await templatesFor(writer)).all[0].subject).toBe(before.subject)
  // It goes on with it later.
  expect(await open(id)).toBe(draft)

  expect((await save(draft)).status).toBe(204)
  expect((await templatesFor(writer)).all).toMatchObject([
    { id, subject: "Rent", approvers: [{ code: code(second), isGone: false }] },
  ])
  const after = await read(writer, memo)
  expect(filesOf(after)).toEqual(filesOf(before))
  expect(signersOf(after)).toEqual(signersOf(before))
  expect(await isKept(filesOf(before).word!)).toBe(true)
  // The memo was the last to have the old file.
  await send(writer, "DELETE", `/memos/${memo}`)
  expect(await isKept(filesOf(before).word!)).toBe(false)
  expect(await isKept(newWord)).toBe(true)
})

it("does not overwrite what another admin saved meanwhile", async () => {
  await db.execute(sql`
    insert into user_roles (user_id, role)
    select id, 'admin' from users where employee_id =
      (select id from employees where code = ${code(second)})
    on conflict do nothing`)
  const id = await addTemplate([first])
  const mine = await open(id)
  const theirs = (await send(second, "POST", `/memo-templates/${id}/draft`))
    .body.id
  // Nobody reads or saves the draft of another admin.
  expect((await save(theirs)).status).not.toBe(204)
  expect((await save(theirs, second)).status).toBe(204)
  const { status, body } = await save(mine)
  expect(status).toBe(409)
  expect(body.error).toBe("record_changed")
  expect(await open(id)).not.toBe(mine)
})

it("keeps the memos of a template that is removed", async () => {
  const id = await addTemplate()
  const memo = (await start(writer, "template", id)).body.id
  const unused = await open(id)
  expect((await send(admin, "DELETE", `/memo-templates/${id}`)).status).toBe(
    204
  )
  expect((await send(admin, "GET", `/memos/${unused}`)).status).not.toBe(200)
  const details = await read(writer, memo)
  expect(details.startedFrom).toMatchObject({
    template: null,
    hasSameText: true,
  })
  expect(await isKept(filesOf(details).word!)).toBe(true)
  expect((await start(writer, "template", id)).status).toBe(404)
  const actions = await db
    .select({ action: activityLog.action })
    .from(activityLog)
    .where(sql`${activityLog.details} ->> 'id' = ${id}`)
  expect(actions.map(({ action }) => action).sort()).toEqual([
    "memo_template.added",
    "memo_template.removed",
  ])
})

it("fills in a new memo from an own earlier one", async () => {
  const id = await publishNew([other])
  const earlier = await read(writer, id)
  const memo = await read(writer, (await start(writer, "memo", id)).body.id)
  expect(memo).toMatchObject({
    subject: earlier.subject,
    number: null,
    startedFrom: { template: null, memo: earlier.number, hasSameText: true },
  })
  expect(signersOf(memo)).toEqual(signersOf(earlier))
  expect(memo.copied).toEqual(earlier.copied)
  // The attachments of the earlier memo stay there.
  expect(filesOf(memo)).toEqual({ ...filesOf(earlier), attachments: [] })
  expect(memo.versions[0].steps.every(({ answeredAt }) => !answeredAt)).toBe(
    true
  )

  await send(writer, "DELETE", `/memos/${memo.id}`)
  expect(await isKept(filesOf(earlier).word!)).toBe(true)
})

it("starts only from own memos that were published", async () => {
  const id = await publishNew()
  // An approver reads it, and somebody else doesn't.
  expect((await start(first, "memo", id)).status).toBe(403)
  expect((await start(other, "memo", id)).status).not.toBe(201)
  const { body } = await send(writer, "POST", "/memos", draftFor([first]))
  expect((await start(writer, "memo", body.id)).status).toBe(403)
})

it("makes a template from an own memo of the admin", async () => {
  const { body } = await send(admin, "POST", "/memos", draftFor([first]))
  for (const kind of kinds) await add(admin, body.id, kind)
  await publish(admin, body.id)
  const from = (memo: string, replaces: string | null = null) =>
    send(admin, "POST", "/memo-templates/drafts/from-memo", { memo, replaces })
  expect((await from(await publishNew())).status).not.toBe(201)
  let started = await from(body.id)
  expect(started.status).toBe(201)
  // Nothing that was started goes without anyone saying so.
  expect((await from(body.id)).status).toBe(409)
  started = await from(body.id, started.body.id)
  expect(started.status).toBe(201)
  expect((await save(started.body.id)).status).toBe(204)
  expect((await templatesFor(writer)).all).toHaveLength(1)
})

it("removes started memos that nobody touched, after an hour", async () => {
  const id = await addTemplate()
  const [old, touched, recent] = [
    (await start(writer, "template", id)).body.id,
    (await start(writer, "template", id)).body.id,
    (await start(writer, "template", id)).body.id,
  ]
  await send(writer, "PUT", `/memos/${touched}`, draftFor([first]))
  for (const one of [old, touched]) {
    await db
      .update(memos)
      .set({
        createdAt: sql`${memos.createdAt} - interval '2 hours'`,
        changedAt: sql`${memos.changedAt} - interval '2 hours'`,
      })
      .where(eq(memos.id, one))
  }
  await start(writer, "template", id)
  const isThere = async (one: string) =>
    (await db.$count(memos, eq(memos.id, one))) === 1
  expect(await isThere(old)).toBe(false)
  expect(await isThere(touched)).toBe(true)
  expect(await isThere(recent)).toBe(true)
})

it("starts one draft, even when a template is opened twice at once", async () => {
  const id = await addTemplate()
  const [one, two] = await Promise.all([open(id), open(id)])
  const drafts = await db
    .select({ id: memos.id })
    .from(memos)
    .where(and(eq(memos.templateId, id), eq(memos.isTemplate, true)))
  expect(drafts).toHaveLength(1)
  expect([one, two]).toContain(drafts[0].id)

  const news = await Promise.all(
    [1, 2].map(() =>
      send(admin, "POST", "/memo-templates/drafts", draftFor([first]))
    )
  )
  expect(news.map(({ status }) => status).sort()).toEqual([201, 409])
  const { ownDraft } = await templatesFor(admin)
  await send(admin, "DELETE", `/memos/${ownDraft}`)
})

it("stops someone who is not an admin any more", async () => {
  const id = await prepareTemplate()
  const role = sql`user_id = (select u.id from users u
    join employees e on e.id = u.employee_id where e.code = ${code(admin)})
    and role = 'admin'`
  const [{ user_id }] = (
    await db.execute<{ user_id: string }>(
      sql`delete from user_roles where ${role} returning user_id`
    )
  ).rows
  const path = `/memos/${id}`
  expect((await send(admin, "PUT", path, draftFor([first]))).status).toBe(403)
  await db.execute(
    sql`insert into user_roles (user_id, role) values (${user_id}, 'admin')`
  )
  expect((await send(admin, "DELETE", path)).status).toBe(204)
})

it("shows who can't sign any more", async () => {
  const id = await addTemplate([first, second])
  const [{ employeeId }] = await db
    .select({ employeeId: employees.id })
    .from(employees)
    .where(eq(employees.code, code(first)))
  await db.insert(statusHistory).values({
    employeeId,
    effectiveFrom: addDays(officeToday(), -1),
    status: "left",
    leavingReason: "Sample reason",
  })
  expect((await templatesFor(writer)).all[0].approvers).toMatchObject([
    { code: code(first), isGone: true },
    { code: code(second), isGone: false },
  ])
  const memo = (await start(writer, "template", id)).body.id
  expect(signersOf(await read(writer, memo))).toContain(code(first))
  expect((await publish(writer, memo)).status).toBe(422)
  // They stay until somebody else is chosen, and nobody can add them.
  const path = `/memos/${memo}`
  const draft = draftFor([first, second], { subject: "Rent for May" })
  expect((await send(writer, "PUT", path, draft)).status).toBe(204)
  expect(signersOf(await read(writer, memo))).toContain(code(first))
  await send(writer, "PUT", path, draftFor([second]))
  expect((await send(writer, "PUT", path, draft)).status).toBe(422)
  expect((await save(await open(id))).status).toBe(422)
})
