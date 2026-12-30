import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { eq, inArray, isNull, sql } from "drizzle-orm"
import { Client } from "pg"
import sharp from "sharp"
import { afterAll, beforeAll, expect, it } from "vitest"

import { decryptFile, fingerprintOf } from "../shared/file-encryption"
import type { OpenedFile } from "../shared/files"
import type { MemoDetails, MemoSummary, OwnSignature } from "../shared/memos"
import {
  add,
  close,
  code,
  db,
  fileStore,
  first,
  other,
  password,
  second,
  send,
  stored,
  writer,
} from "../worker/memo-test-app"
import {
  boxOf,
  checkOldApp,
  movePasswords,
  moveOldApp,
  type Moved,
} from "./move-old-memo-app"
import { hashOf, readOldApp, type OldApp } from "./old-memo-app"
import { addSampleData } from "./sample-data"
import { makeOldApp, samplePasswordHash } from "./sample-old-memo-app"
import { emails, employees, memos, signatures, users } from "./schema"

const databaseName = "old_memo_app_test"
const secret = "made-up key for tests, long enough to be accepted"
const files = { store: fileStore, secret }
const address = (person: number) => `person${person}@example.com`

const admin = new Client({ connectionString: process.env.TEST_DATABASE_URL })
const oldUrl = new URL(process.env.TEST_DATABASE_URL!)
oldUrl.pathname = `/${databaseName}`
const client = new Client({ connectionString: oldUrl.href })
let folder: string
let old: OldApp
let moved: Moved

beforeAll(async () => {
  await admin.connect()
  await admin.query(`drop database if exists ${databaseName}`)
  await admin.query(`create database ${databaseName}`)
  await client.connect()
  folder = await mkdtemp(join(tmpdir(), "old-memo-app-"))
  await makeOldApp(client, folder, [
    address(writer),
    address(first),
    address(second),
    address(other),
    "stranger@example.com",
  ])
  await addSampleData(db)
  old = await readOldApp(client, folder)
})
afterAll(async () => {
  await client.end()
  await admin.query(`drop database ${databaseName}`)
  await admin.end()
  await rm(folder, { recursive: true })
  await close()
})

const list = async (person: number) =>
  (await send<MemoSummary[]>(person, "GET", "/memos")).body
async function open(person: number, subject: string) {
  const { id } = (await list(person)).find((memo) => memo.subject === subject)!
  return (await send<MemoDetails>(person, "GET", `/memos/${id}`)).body
}
async function contentOf(person: number, memo: MemoDetails, file: string) {
  const { body } = await send<OpenedFile>(
    person,
    "POST",
    `/memos/${memo.id}/files/${file}/open`
  )
  const content = await decryptFile(body.key, stored.get(file)!)
  expect(await fingerprintOf(content)).toBe(body.fingerprint)
  return new Uint8Array(content)
}

it("moves nothing while someone has no record", async () => {
  const change = (companyEmail: string) =>
    db
      .update(employees)
      .set({ companyEmail })
      .where(eq(employees.code, code(first)))
  await change("someone-else@example.com")
  await expect(moveOldApp(db, files, old)).rejects.toThrow(
    "1 of 4 people have no record"
  )
  expect(await db.$count(memos)).toBe(0)
  await change(address(first))
})

it("says what to do if an address has a login without its record", async () => {
  const link = (employeeId: string | null) =>
    db
      .update(users)
      .set({ employeeId })
      .where(eq(users.email, address(writer)))
  const [{ id }] = await db
    .select({ id: employees.id })
    .from(employees)
    .where(eq(employees.code, code(writer)))
  await link(null)
  await expect(moveOldApp(db, files, old)).rejects.toThrow("Give a login")
  await link(id)
})

it("moves nothing if the document of a sent memo is missing", async () => {
  const read = (key: string) =>
    key.startsWith("memoVersions/unsigned")
      ? Promise.resolve(null)
      : old.read(key)
  await expect(moveOldApp(db, files, { ...old, read })).rejects.toThrow(
    "Memo 2 of 8, from the oldest: Its document is missing"
  )
  expect(await db.$count(memos)).toBe(0)
})

it("takes a sent memo whose own page stayed empty", async () => {
  const empty = {
    ...old,
    read: (key: string) =>
      key.startsWith("memoVersions/unsigned")
        ? Promise.resolve(null)
        : old.read(key),
    memos: old.memos.map((memo) => ({
      ...memo,
      versions: memo.versions.map((version) => ({
        ...version,
        wasNeverSaved: memo.id === "unsigned",
      })),
    })),
  }
  expect(await checkOldApp(db, files, empty)).toMatchObject({ memos: 7 })
})

it("names every memo that something is wrong with", async () => {
  const read = (key: string) =>
    /^memoVersions\/(unsigned|waiting)/.test(key)
      ? Promise.resolve(null)
      : old.read(key)
  await expect(checkOldApp(db, files, { ...old, read })).rejects.toThrow(
    "Memo 2 of 8, from the oldest: Its document is missing, and may never have been saved. Memo 3 of 8, from the oldest: Its document is missing, and may never have been saved."
  )
})

it("moves nothing if a signed PDF was changed", async () => {
  const path = join(folder, "memoReviews/approved-1.pdf")
  const before = await old.read("memoReviews/approved-1.pdf")
  await writeFile(path, "something else")
  await expect(moveOldApp(db, files, old)).rejects.toThrow(
    "Memo 1 of 8, from the oldest: Its signed PDF isn't ready"
  )
  expect(await db.$count(memos)).toBe(0)
  await writeFile(path, before!)
})

it("can check everything without a change", async () => {
  const count = stored.size
  expect(await checkOldApp(db, files, old)).toMatchObject({
    signatures: 3,
    memos: 7,
  })
  expect(await db.$count(memos)).toBe(0)
  expect(await db.$count(signatures)).toBe(0)
  expect(stored.size).toBe(count)
})

it("moves everything once, without telling anyone", async () => {
  moved = await moveOldApp(db, files, old)
  expect(moved).toEqual({
    logins: 0,
    signatures: 3,
    memos: 7,
    memosBefore: 0,
    memosLeftOut: 1,
    attachmentsLeftOut: 1,
  })
  const countOfFiles = stored.size
  expect(await moveOldApp(db, files, old)).toMatchObject({
    signatures: 0,
    memos: 0,
    memosBefore: 7,
  })
  expect(stored.size).toBe(countOfFiles)

  expect(await db.$count(emails)).toBe(0)
  for (const person of [writer, first, second, other]) {
    expect((await list(person)).some(({ hasNews }) => hasNews)).toBe(false)
  }
  expect(await list(6)).toEqual([])
})

it("keeps an approved memo as it was signed", async () => {
  const memo = await open(writer, "Old memo: fire safety training")
  expect(memo).toMatchObject({
    number: "NZ/MEMO/2026/0001",
    status: "approved",
    at: "2026-11-04T04:00:00.000Z",
    versions: [{ version: 1, outcome: "approved" }],
  })
  const [version] = memo.versions
  expect(
    version.steps.map(({ person, box, status, answeredAt }) => [
      person.code,
      box,
      status,
      answeredAt,
    ])
  ).toEqual([
    [code(writer), null, "signed", "2026-11-02T05:00:00.000Z"],
    [code(first), null, "signed", "2026-11-03T04:00:00.000Z"],
    [code(second), null, "signed", "2026-11-04T04:00:00.000Z"],
  ])
  expect(memo.events.map(({ kind, message }) => [kind, message])).toEqual([
    ["published", null],
    ["signed", "Please also ask the second floor"],
    ["signed", null],
  ])
  const pdf = await contentOf(second, memo, version.pdf!.id)
  expect(hashOf(pdf)).toBe(
    hashOf((await old.read("memoReviews/approved-1.pdf"))!)
  )
  expect(version.word?.name).toBe("Old memo: fire safety training.docx")
  await contentOf(writer, memo, version.word!.id)
  expect(version.attachments.map(({ name }) => name)).toEqual(["Plan.pdf"])
  await contentOf(first, memo, version.attachments[0].id)
})

it("keeps an approval without a signature", async () => {
  const memo = await open(other, "Old memo: office hours in Ramadan")
  expect(memo.status).toBe("approved")
  const [version] = memo.versions
  expect(version.steps.map(({ status }) => status)).toEqual([
    "signed",
    "signed",
  ])
  const { status, body } = await send(
    other,
    "GET",
    `/memos/${memo.id}/signatures/${version.id}`
  )
  expect([status, body]).toEqual([200, {}])
})

it("goes on with a memo that waits, up to its approval", async () => {
  const memo = await open(second, "Old memo: twelve chairs")
  expect(memo).toMatchObject({
    status: "waiting",
    isMyTurn: true,
    waitsFor: { code: code(second) },
  })
  const [version] = memo.versions
  const [own, , last] = version.steps
  expect(own.box!.page).toBe(1)
  // 60 points from the left and 185 up to its top, on a page of A4.
  expect(own.box!.x).toBeCloseTo(60 / 595, 2)
  expect(own.box!.y).toBeCloseTo(1 - 185 / 842, 2)
  expect(last).toMatchObject({ status: "waiting" })

  const path = `/memos/${memo.id}`
  const pictures = await send<Record<string, string>>(
    second,
    "GET",
    `${path}/signatures/${version.id}`
  )
  expect(Object.keys(pictures.body)).toHaveLength(2)

  const signed = await send(second, "POST", `${path}/sign`, {
    version: version.id,
    password,
  })
  expect(signed.status).toBe(204)
  expect((await open(writer, memo.subject)).status).toBe("approved")
})

it("goes on with memos that came back, and with a draft", async () => {
  const returned = await open(writer, "Old memo: two printers")
  expect(returned).toMatchObject({ status: "returned", canPrepare: true })
  expect(returned.versions.map(({ outcome }) => outcome)).toEqual([
    null,
    "returned",
  ])
  expect(returned.versions[0].word).not.toBeNull()
  expect(returned.versions[1].steps[1]).toMatchObject({
    status: "returned",
    reason: "How long is the guarantee?",
  })

  const recalled = await open(writer, "Old memo: new door locks")
  expect(recalled).toMatchObject({ status: "taken_back", canPrepare: true })
  expect(recalled.versions).toHaveLength(2)
  expect(recalled.versions[0].pdf).not.toBeNull()

  const draft = await open(writer, "Old memo: parking")
  expect(draft).toMatchObject({ status: "draft", number: null })
  const [version] = draft.versions
  expect(version.steps.map(({ person }) => person.code)).toEqual([
    code(writer),
    code(first),
  ])
  expect(version.attachments.map(({ name }) => name)).toEqual(["Offer.pdf"])
  expect(await add(writer, draft.id, "pdf", { pages: 1 })).toBeTruthy()
  // Nobody else learns that there is a draft.
  expect((await list(first)).map(({ id }) => id)).not.toContain(draft.id)
})

it("keeps a memo that was put away as cancelled", async () => {
  const memo = await open(writer, "Old memo: summer party")
  expect(memo.status).toBe("cancelled")
  expect(memo.events.at(-1)).toMatchObject({
    kind: "cancelled",
    message: "Not this year",
  })
})

it("gives each person their signature, without the paper of a photo", async () => {
  const own = await db
    .select()
    .from(signatures)
    .where(isNull(signatures.replacedAt))
  expect(own).toHaveLength(3)
  const { body } = await send<OwnSignature>(first, "GET", "/signature")
  const picture = Buffer.from(body.image.split(",")[1], "base64")
  const { format, hasAlpha } = await sharp(picture).metadata()
  expect([format, hasAlpha]).toEqual(["png", true])
  const { data, info } = await sharp(picture)
    .raw()
    .toBuffer({ resolveWithObject: true })
  let empty = 0
  for (let at = 3; at < data.length; at += 4) if (data[at] === 0) empty++
  expect(empty / (info.width * info.height)).toBeGreaterThan(0.5)
})

it("doesn't bring back what someone removed here", async () => {
  const draft = await open(writer, "Old memo: parking")
  await send(writer, "DELETE", `/memos/${draft.id}`)
  await send(first, "DELETE", "/signature")
  const count = await db.$count(memos)
  expect(await moveOldApp(db, files, old)).toMatchObject({
    memos: 0,
    signatures: 0,
  })
  expect(await db.$count(memos)).toBe(count)
  const { body } = await send(first, "GET", "/signature")
  expect(body).toBeNull()
})

it("finds the place on pages that are stored on their side", () => {
  // Near the lower left corner of a page that is 200 wide and 100 high.
  const place = { page: 0, x: 20, y: 10, width: 40, height: 5 }
  const at = (angle: number) => {
    const { x, y, width, height } = boxOf(
      place,
      { x: 0, y: 0, width: 200, height: 100 },
      angle
    )
    return [x, y, width, height].map((share) => Number(share.toFixed(3)))
  }
  expect(at(0)).toEqual([0.1, 0.85, 0.2, 0.05])
  expect(at(90)).toEqual([0.1, 0.1, 0.05, 0.2])
  expect(at(180)).toEqual([0.7, 0.1, 0.2, 0.05])
  expect(at(270)).toEqual([0.85, 0.7, 0.05, 0.2])
})

it("moves passwords only for those who never signed in here", async () => {
  await db.execute(sql`create schema if not exists neon_auth`)
  await db.execute(
    sql`create table neon_auth."user" (id uuid primary key default gen_random_uuid(), email text, "emailVerified" boolean default false)`
  )
  await db.execute(
    sql`create table neon_auth.account ("userId" uuid, "providerId" text, password text)`
  )
  await db.execute(sql`create table neon_auth.session ("userId" uuid)`)
  try {
    const people = [writer, other].map(address)
    await db
      .update(users)
      .set({ authUserId: null })
      .where(inArray(users.email, people))
    const made: string[] = []
    const createAccount = async (email: string) => {
      made.push(email)
      await db.execute(sql`with one as (
        insert into neon_auth."user" (email) values (${email}) returning id
      ) insert into neon_auth.account select id, 'credential', 'x' from one`)
    }
    // The other one only used Microsoft in the old app.
    expect(await movePasswords(db, { createAccount }, old)).toEqual({
      moved: 1,
      failed: 1,
    })
    expect(made).toEqual([address(writer)])
    const { rows } = await db.execute(sql`
      select u.id, a.password, u."emailVerified" as checked from neon_auth."user" u
      join neon_auth.account a on a."userId" = u.id`)
    expect(rows).toEqual([
      { id: expect.any(String), password: samplePasswordHash, checked: true },
    ])
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, address(writer)))
    expect(user.authUserId).toBe(rows[0].id)
  } finally {
    await db.execute(sql`drop schema neon_auth cascade`)
  }
})
