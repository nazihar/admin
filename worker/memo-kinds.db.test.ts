import { and, eq, inArray, isNull } from "drizzle-orm"
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest"

import {
  emails,
  employees,
  files,
  news,
  statusHistory,
  users,
} from "../db/schema"
import { encryptedSize } from "../shared/files"
import type { Upload } from "../shared/files"
import type {
  MemoDetails,
  MemoDraft,
  MemoKind,
  MemoSummary,
} from "../shared/memos"
import { addDays } from "../shared/leave-days"
import { officeToday } from "../shared/today"
import { handOverMemos } from "./memo-handover"
import {
  add,
  close,
  code,
  db,
  draftFor,
  first,
  other,
  password,
  prepareMemoTests,
  second,
  send,
  stored,
  writer,
} from "./memo-test-app"

beforeAll(prepareMemoTests)
beforeEach(async () => {
  await db.delete(news)
  await db.delete(emails)
})
afterAll(close)

const read = async (person: number, id: string) =>
  (await send<MemoDetails>(person, "GET", `/memos/${id}`)).body
const statusOf = async (
  person: number,
  method: string,
  path: string,
  body?: unknown
) => (await send(person, method, path, body)).status
const latestOf = async (id: string) =>
  (await read(writer, id)).versions.find(({ publishedAt }) => publishedAt)!.id
const isWaiting = async (person: number, id: string) =>
  (await send<MemoSummary[]>(person, "GET", "/memos/waiting")).body.some(
    (memo) => memo.id === id
  )

async function prepare(kind: MemoKind, changes: Partial<MemoDraft> = {}) {
  const { body } = await send(
    writer,
    "POST",
    "/memos",
    draftFor([first, second], { kind, copied: [code(other)], ...changes })
  )
  await add(writer, body.id, "word")
  await add(writer, body.id, "pdf")
  return body.id
}
async function publish(kind: MemoKind) {
  const id = await prepare(kind)
  expect(await statusOf(writer, "POST", `/memos/${id}/publish`, {})).toBe(204)
  return id
}
const approveAs = async (person: number, id: string) =>
  statusOf(person, "POST", `/memos/${id}/approve`, {
    version: await latestOf(id),
  })
async function publishApproved() {
  const id = await publish("paper")
  expect(await approveAs(first, id)).toBe(204)
  expect(await approveAs(second, id)).toBe(204)
  return id
}

let count = 0
const start = (person: number, id: string, type = "application/pdf") =>
  send<Upload>(person, "POST", `/memos/${id}/paper`, {
    name: "Scan.pdf",
    type,
    size: 1000,
    fingerprint: String(++count).padStart(64, "0"),
  })
async function scan(id: string) {
  const { status, body } = await start(writer, id)
  expect(status).toBe(201)
  stored.set(body.id, new ArrayBuffer(encryptedSize(1000)))
  const path = `/memos/${id}/paper/${body.id}/finish`
  expect(await statusOf(writer, "POST", path)).toBe(204)
  return body.id
}
const save = (
  person: number,
  id: string,
  files: string[],
  place: string | null = null
) => statusOf(person, "PUT", `/memos/${id}/paper`, { files, place })

const told = async () =>
  (
    await db
      .select({ to: users.email, kind: news.kind })
      .from(news)
      .innerJoin(users, eq(users.id, news.userId))
  )
    .map(({ to, kind }) => `${to.split("@")[0]} ${kind}`)
    .sort()

it("is approved without any signature", async () => {
  const id = await publish("approve")
  // There is no place for a signature, also if the browser sent one.
  const [{ kind, steps }] = (await read(writer, id)).versions
  expect(kind).toBe("approve")
  expect(steps.map(({ box }) => box)).toEqual([null, null, null])

  expect(await approveAs(second, id)).toBe(403)
  expect(await approveAs(other, id)).toBe(404)
  expect(await approveAs(first, id)).toBe(204)
  expect(await approveAs(first, id)).toBe(403)
  await db.delete(news)
  expect(await approveAs(second, id)).toBe(204)
  expect(await told()).toEqual([
    `person${writer} memo_approved`,
    `person${other} memo_copy`,
  ])

  const memo = await read(writer, id)
  expect(memo).toMatchObject({ status: "approved", canAddPaper: false })
  expect(memo.versions[0].steps.map(({ status }) => status)).toEqual([
    "signed",
    "signed",
    "signed",
  ])
  expect(memo.events.map((event) => event.kind).sort()).toEqual([
    "approved",
    "approved",
    "published",
  ])
  const version = await latestOf(id)
  expect(
    (await send(writer, "GET", `/memos/${id}/signatures/${version}`)).body
  ).toEqual({})
})

it("never takes one kind of answer for the other", async () => {
  const signed = await prepare("sign")
  // The writer's own signature needs their password.
  expect(await statusOf(writer, "POST", `/memos/${signed}/publish`, {})).toBe(
    422
  )
  expect(
    await statusOf(writer, "POST", `/memos/${signed}/publish`, { password })
  ).toBe(204)
  expect(await approveAs(first, signed)).toBe(403)

  const approved = await publish("approve")
  expect(
    await statusOf(first, "POST", `/memos/${approved}/sign`, {
      version: await latestOf(approved),
      password,
    })
  ).toBe(403)
})

it("waits for the signed paper after the last approval", async () => {
  const id = await publish("paper")
  expect((await start(writer, id)).status).toBe(403)
  expect(await approveAs(first, id)).toBe(204)
  await db.delete(news)
  expect(await approveAs(second, id)).toBe(204)
  expect(await told()).toEqual([`person${writer} memo_paper`])
  expect(await read(writer, id)).toMatchObject({
    status: "paper",
    canAddPaper: true,
    canTakeBack: true,
    canCancel: true,
    canMark: false,
  })
  expect(await read(first, id)).toMatchObject({
    status: "paper",
    canAddPaper: false,
    canCancel: false,
  })
  expect(await isWaiting(writer, id)).toBe(true)
  expect(await isWaiting(second, id)).toBe(false)
  // Those with a copy only get it once it is complete.
  expect(await statusOf(other, "GET", `/memos/${id}`)).toBe(404)
})

it("is approved once the signed paper is there", async () => {
  const id = await publishApproved()
  expect((await start(first, id)).status).toBe(403)
  expect((await start(other, id)).status).toBe(404)
  expect((await start(writer, id, "text/plain")).status).toBe(422)

  const pages = [await scan(id), await scan(id)]
  // Nobody sees the files before they are complete.
  expect((await read(first, id)).versions[0].paper).toBeNull()
  const open = (person: number, file: string) =>
    statusOf(person, "POST", `/memos/${id}/files/${file}/open`)
  expect(await open(first, pages[0])).toBe(404)

  const unsent = (await start(writer, id)).body.id
  for (const files of [[], [unsent], [crypto.randomUUID()]]) {
    expect(await save(writer, id, files)).toBe(422)
  }
  expect(await save(first, id, pages)).toBe(403)
  await db.delete(news)
  expect(await save(writer, id, pages, " Made-up shelf ")).toBe(204)
  expect(await told()).toEqual([
    `person${second} memo_complete`,
    `person${first} memo_complete`,
    `person${other} memo_copy`,
  ])

  const memo = await read(other, id)
  expect(memo).toMatchObject({ status: "approved", canAddPaper: false })
  expect(memo.versions[0]).toMatchObject({
    outcome: "approved",
    paper: { place: "Made-up shelf", by: { code: code(writer) } },
  })
  expect(memo.versions[0].paper!.files.map((file) => file.id).sort()).toEqual(
    [...pages].sort()
  )
  expect(await open(other, pages[0])).toBe(200)
  expect(stored.has(unsent)).toBe(false)
  const { readAt } = await read(writer, id)
  await send(writer, "POST", `/memos/${id}/seen`, { until: readAt })
  expect(await isWaiting(writer, id)).toBe(false)
})

it("keeps pages that come over several days, but not what was given up", async () => {
  const id = await publishApproved()
  const page = await scan(id)
  const unsent = (await start(writer, id)).body.id
  const old = await scan(id)
  const startedAgo = (file: string, days: number) =>
    db
      .update(files)
      .set({ createdAt: new Date(Date.now() - days * 24 * 60 * 60 * 1000) })
      .where(eq(files.id, file))
  await startedAgo(page, 2)
  await startedAgo(unsent, 2)
  await startedAgo(old, 8)
  const last = await scan(id)
  const left = await db
    .select({ id: files.id })
    .from(files)
    .where(and(inArray(files.id, [page, unsent, old]), isNull(files.removedAt)))
  expect(left).toEqual([{ id: page }])
  expect(await save(writer, id, [page, last])).toBe(204)
})

it("lets the writer change a wrong scan", async () => {
  const id = await publishApproved()
  const wrong = await scan(id)
  const right = await scan(id)
  await save(writer, id, [wrong, right])
  const missing = await scan(id)
  expect((await read(writer, id)).versions[0].paper!.files).toHaveLength(2)
  await db.delete(news)
  expect(await save(writer, id, [right, missing])).toBe(204)
  expect(await told()).toEqual([])
  const memo = await read(writer, id)
  expect(memo.status).toBe("approved")
  expect(memo.events.map(({ kind }) => kind)).toContain("paper_changed")
  expect(memo.versions[0].paper!.files.map((file) => file.id).sort()).toEqual(
    [right, missing].sort()
  )
  expect(await save(first, id, [right])).toBe(403)
})

it("can still be taken back while it is signed on paper", async () => {
  const id = await publishApproved()
  await scan(id)
  await db.delete(news)
  expect(await statusOf(first, "POST", `/memos/${id}/take-back`)).toBe(403)
  expect(await statusOf(writer, "POST", `/memos/${id}/take-back`)).toBe(204)
  expect(await told()).toEqual([
    `person${second} memo_withdrawn`,
    `person${first} memo_withdrawn`,
  ])
  const memo = await read(writer, id)
  expect(memo).toMatchObject({ status: "taken_back", canAddPaper: false })
  expect(memo.versions.map(({ kind }) => kind)).toEqual(["paper", "paper"])

  // The next version can be of another kind.
  expect(
    await statusOf(
      writer,
      "PUT",
      `/memos/${id}`,
      draftFor([first], { kind: "approve", note: "Made-up note" })
    )
  ).toBe(204)
  expect(await statusOf(writer, "POST", `/memos/${id}/publish`, {})).toBe(204)
  expect(await approveAs(first, id)).toBe(204)
  expect((await read(writer, id)).status).toBe("approved")
})

it("can be cancelled while it is signed on paper", async () => {
  const id = await publishApproved()
  const page = await scan(id)
  expect(
    await statusOf(writer, "POST", `/memos/${id}/cancel`, { reason: null })
  ).toBe(204)
  expect(await save(writer, id, [page])).toBe(403)
  expect((await read(first, id)).status).toBe("cancelled")
})

it("starts a new memo of the same kind, without the scan", async () => {
  const id = await publishApproved()
  await save(writer, id, [await scan(id)])
  const again = await send(writer, "POST", "/memos/start", { from: "memo", id })
  expect(again.status).toBe(201)
  expect((await read(writer, again.body.id)).versions[0]).toMatchObject({
    kind: "paper",
    paper: null,
    attachments: [],
  })
})

it("goes to the manager when its writer leaves, also as an approver", async () => {
  const manager = 5
  const id = await prepare("paper", {
    approvers: draftFor([manager]).approvers,
  })
  await send(writer, "POST", `/memos/${id}/publish`, {})
  expect(await approveAs(manager, id)).toBe(204)
  const today = officeToday()
  const [{ id: employeeId }] = await db
    .select({ id: employees.id })
    .from(employees)
    .where(eq(employees.code, code(writer)))
  await db.insert(statusHistory).values({
    employeeId,
    effectiveFrom: addDays(today, -1),
    status: "left",
    leavingReason: "Sample reason",
  })
  await handOverMemos(db, today)
  const memo = await read(manager, id)
  expect(memo).toMatchObject({
    isMine: true,
    status: "paper",
    canAddPaper: true,
  })
  expect(memo.versions[0].steps.map(({ person }) => person.code)).toEqual([
    code(writer),
    code(manager),
  ])
})
