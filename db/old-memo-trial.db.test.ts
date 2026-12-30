import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { eq, like, sql } from "drizzle-orm"
import { Client } from "pg"
import { afterAll, beforeAll, expect, it } from "vitest"

import type { MemoDetails, MemoSummary } from "../shared/memos"
import {
  add,
  draftFor,
  close,
  db,
  fileStore,
  first,
  other,
  send,
  stored,
  writer,
} from "../worker/memo-test-app"
import { handOverMemos } from "../worker/memo-handover"
import { moveOldApp } from "./move-old-memo-app"
import { readOldApp, type OldApp } from "./old-memo-app"
import { removeTrial, tryOldApp } from "./old-memo-trial"
import { addSampleData } from "./sample-data"
import { makeOldApp } from "./sample-old-memo-app"
import {
  departments,
  emails,
  employees,
  files,
  jobHistory,
  memos,
  news,
  signatures,
  tasks,
  users,
} from "./schema"

const databaseName = "old_memo_trial_test"
const context = {
  store: fileStore,
  secret: "made-up key for tests, long enough to be accepted",
}
/** Signs in as someone made up, and signs second in the old app. */
const owner = { email: "person3@example.com", oldEmail: " Second@Old.example" }

const admin = new Client({ connectionString: process.env.TEST_DATABASE_URL })
const oldUrl = new URL(process.env.TEST_DATABASE_URL!)
oldUrl.pathname = `/${databaseName}`
const client = new Client({ connectionString: oldUrl.href })
let folder: string
let old: OldApp

beforeAll(async () => {
  await admin.connect()
  await admin.query(`drop database if exists ${databaseName}`)
  await admin.query(`create database ${databaseName}`)
  await client.connect()
  folder = await mkdtemp(join(tmpdir(), "old-memo-trial-"))
  await makeOldApp(
    client,
    folder,
    ["writer", "first", "second", "third", "stranger"].map(
      (name) => `${name}@old.example`
    )
  )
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

const start = (onlyCheck = false) =>
  tryOldApp(db, context, old, owner, { onlyCheck })

async function addDraft(person: number) {
  const { body } = await send(person, "POST", "/memos", draftFor([]))
  await add(person, body.id, "word")
  return body.id
}

/** Every value of every table but the log, as one text. */
async function everything() {
  const { rows } = await db.execute<{ name: string }>(
    sql`select table_name as name from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'
        and table_name not in ('activity_log', 'memo_numbers')
      order by table_name`
  )
  const all: Record<string, unknown> = {}
  for (const { name } of rows) {
    const { rows: values } = await db.execute<{ value: string }>(
      sql`select t::text as value from ${sql.identifier(name)} t order by 1`
    )
    all[name] = values.map(({ value }) => value)
  }
  return all
}

it("changes nothing when it only checks", async () => {
  const before = await everything()
  expect(await start(true)).toMatchObject({
    people: 3,
    memos: 7,
    signatures: 3,
    memosBefore: 0,
  })
  expect(await everything()).toEqual(before)
  expect(stored.size).toBe(0)
})

it("says if the owner has another address there", async () => {
  await expect(
    tryOldApp(
      db,
      context,
      old,
      { ...owner, oldEmail: owner.email },
      { onlyCheck: true }
    )
  ).rejects.toThrow("OLD_APP_EMAIL")
})

it("leaves no file behind if something is in the way", async () => {
  const read = (key: string) =>
    key.startsWith("memoVersions/draft") ? null : old.read(key)
  const last = old.memos.map((memo) =>
    memo.id === "draft"
      ? {
          ...memo,
          versions: [{ ...memo.versions[0], file: "memoVersions/x.xlsx" }],
        }
      : memo
  )
  await expect(
    tryOldApp(
      db,
      context,
      { ...old, memos: last, read: async (key) => read(key) },
      owner,
      { onlyCheck: false }
    )
  ).rejects.toThrow("only Word files")
  expect(stored.size).toBe(0)
  expect(await db.$count(memos)).toBe(0)
})

it("shows the owner their memos, and removes all of it again", async () => {
  // What was there before stays.
  const own = await addDraft(first)
  const filesBefore = stored.size
  const before = await everything()

  const trial = await start()
  expect(trial).toMatchObject({ people: 3, memos: 7, signatures: 3 })
  await expect(start()).rejects.toThrow("Remove them first")

  const seen = (await send<MemoSummary[]>(writer, "GET", "/memos")).body
  expect(seen.length).toBeGreaterThan(0)
  expect(seen.length).toBeLessThanOrEqual(trial.memosOfTheOwner)
  const theirs = (await send<MemoSummary[]>(other, "GET", "/memos")).body
  expect(theirs.some(({ subject }) => subject.startsWith("Old memo"))).toBe(
    false
  )

  // Nobody of them can sign in or gets an email.
  const people = await db
    .select({ email: users.email, disabledAt: users.disabledAt })
    .from(users)
    .where(like(users.email, "%@example.invalid"))
  expect(people).toHaveLength(3)
  expect(people.every(({ disabledAt }) => disabledAt)).toBe(true)
  expect(await db.$count(emails)).toBe(0)
  expect(JSON.stringify(await everything())).not.toContain("old.example")

  // The owner tries things: a memo of their own from an old one, a comment,
  // an answer. And the morning comes.
  const answers: number[] = []
  for (const memo of seen) {
    const details = (
      await send<MemoDetails>(writer, "GET", `/memos/${memo.id}`)
    ).body
    if (!details.isMyTurn) continue
    const { status } = await send(writer, "POST", `/memos/${memo.id}/return`, {
      version: details.versions.at(-1)!.id,
      reason: "Fewer chairs",
    })
    answers.push(status)
  }
  expect(answers).toEqual([204])
  await addDraft(writer)
  await handOverMemos(db, "2026-12-30")
  await db.insert(news).values({
    userId: (
      await db.select().from(users).where(eq(users.email, owner.email))
    )[0].id,
    kind: "memo_turn",
    text: "Old memo: twelve chairs",
    path: "/memos",
  })

  await expect(removeTrial(db, context, { onlyMadeUp: true })).rejects.toThrow(
    "The real memos are there"
  )
  const removed = await removeTrial(db, context)
  expect(removed).toMatchObject({
    memos: 8,
    people: 3,
    peopleWithoutName: 0,
    signatures: expect.any(Number),
  })
  expect(await everything()).toEqual(before)
  expect(stored.size).toBe(filesBefore)
  expect(await db.$count(memos, eq(memos.id, own))).toBe(1)
})

it("lets an owner who is in no memo read the approved ones", async () => {
  const listed = async () =>
    (await send<MemoSummary[]>(writer, "GET", "/memos")).body.filter(
      ({ subject }) => subject.startsWith("Old memo")
    )
  const stranger = { email: owner.email, oldEmail: "stranger@old.example" }
  const options = { onlyCheck: false }

  await tryOldApp(db, context, old, stranger, options)
  expect(await listed()).toEqual([])
  await removeTrial(db, context)

  const reader = { ...stranger, readsAll: true }
  expect(await tryOldApp(db, context, old, reader, options)).toMatchObject({
    people: 4,
    memosOfTheOwner: 0,
    copiesForTheOwner: 2,
  })
  const memosToRead = await listed()
  expect(memosToRead.map(({ status }) => status)).toEqual([
    "approved",
    "approved",
  ])
  const { status, body } = await send<MemoDetails>(
    writer,
    "GET",
    `/memos/${memosToRead[0].id}`
  )
  expect(status).toBe(200)
  expect(body.isMyTurn).toBe(false)
  await removeTrial(db, context)
  expect(await listed()).toEqual([])

  const standIn = { ...reader, standsIn: true }
  expect(await tryOldApp(db, context, old, standIn, options)).toMatchObject({
    people: 3,
    memosOfTheOwner: 7,
    copiesForTheOwner: 0,
  })
  expect(await listed()).toHaveLength(7)
  await removeTrial(db, context)
})

it("can come and go again, also after made-up memos were moved", async () => {
  expect(await start()).toMatchObject({ memos: 7, memosBefore: 0 })
  await removeTrial(db, context)

  const change = (email: string, companyEmail: string) =>
    db
      .update(employees)
      .set({ companyEmail })
      .where(eq(employees.companyEmail, email))
  const pairs = [
    ["person3@example.com", "writer@old.example"],
    ["person4@example.com", "first@old.example"],
    ["person2@example.com", "second@old.example"],
    ["person8@example.com", "third@old.example"],
  ]
  for (const [here, there] of pairs) await change(here, there)
  await moveOldApp(db, context, old)
  for (const [here, there] of pairs) await change(there, here)

  expect(await removeTrial(db, context)).toMatchObject({ memos: 7, people: 0 })
  expect(await start()).toMatchObject({ memos: 7, memosBefore: 0 })
  expect(await removeTrial(db, context)).toMatchObject({ memos: 7, people: 3 })
  expect(await db.$count(files, like(files.name, "Old memo%"))).toBe(0)
})

it("takes the name of someone who can't go", async () => {
  await start()
  const [person] = await db
    .select()
    .from(employees)
    .where(like(employees.companyEmail, "%@example.invalid"))
    .limit(1)
  const [{ id: givenBy }] = await db
    .select()
    .from(users)
    .where(eq(users.email, owner.email))
  await db
    .insert(tasks)
    .values({ title: "Made-up task", assigneeId: person.id, givenBy })
  expect(await removeTrial(db, context)).toMatchObject({
    people: 2,
    peopleWithoutName: 1,
  })
  const [after] = await db
    .select()
    .from(employees)
    .where(eq(employees.id, person.id))
  expect(after.fullName).toBe("Removed person")
  expect(
    await db.$count(signatures, eq(signatures.employeeId, person.id))
  ).toBe(0)
  expect(await start(true)).toMatchObject({ memos: 7 })
})

it("comes with memos of people whose login was deleted there", async () => {
  const people = old.people.filter(({ id }) => id !== "first")
  expect(
    await tryOldApp(db, context, { ...old, people }, owner, {
      onlyCheck: true,
    })
  ).toMatchObject({ people: 3, memos: 7 })
})

it("removes what the owner changed or drew during the trial", async () => {
  const earlier = await addDraft(first)
  const signaturesBefore = await db.$count(signatures)
  await start()
  await add(first, earlier, "attachment")
  const { status } = await send(
    writer,
    "PUT",
    "/signature",
    await old.read("signatures/writer")
  )
  expect(status).toBeLessThan(300)
  // Someone made up gets the job of the old people.
  const [{ id: departmentId }] = await db
    .select()
    .from(departments)
    .where(eq(departments.name, "From the old memo app"))
  const madeUp = eq(
    jobHistory.employeeId,
    db
      .select({ id: employees.id })
      .from(employees)
      .where(eq(employees.companyEmail, "person5@example.com"))
  )
  await db.update(jobHistory).set({ departmentId }).where(madeUp)
  await removeTrial(db, context)
  expect(await db.$count(memos, eq(memos.id, earlier))).toBe(0)
  expect(await db.$count(signatures)).toBe(signaturesBefore)
})

it("refuses any site without the made-up people", async () => {
  await db
    .update(employees)
    .set({ companyEmail: sql`'real' || ${employees.companyEmail}` })
  await expect(start()).rejects.toThrow("This isn't the test site.")
  await expect(removeTrial(db, context)).rejects.toThrow(
    "This isn't the test site."
  )
})
