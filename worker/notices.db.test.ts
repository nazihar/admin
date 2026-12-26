import { eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it } from "vitest"

import {
  addSampleData,
  noAuth,
  sampleSignIn,
  testIdentify,
} from "../db/sample-data"
import { activityLog, emails, noticeReads, notices } from "../db/schema"
import { freshDatabase } from "../db/test-database"
import type { Home } from "../shared/home"
import { addDays } from "../shared/leave-days"
import type { NoticeDetails, NoticeSummary } from "../shared/notices"
import { officeToday } from "../shared/today"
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
// An admin outside HR, employees and a manager.
const others = [2, 3, 5, 6]
const today = officeToday()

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

const notice = {
  title: "Office hours during Eid",
  body: "The office closes at 3 pm.",
  shownUntil: addDays(today, 5),
}
const add = async (changes: Record<string, unknown> = {}) =>
  (
    (await send(hr, "POST", "/notices", { ...notice, ...changes })).body as {
      id: string
    }
  ).id
const read = async (person: number, id: string) =>
  (await send(person, "GET", `/notices/${id}`)).body as NoticeDetails
const listed = async (person: number, id: string) =>
  ((await send(person, "GET", "/notices")).body as NoticeSummary[]).find(
    (one) => one.id === id
  )
const atHome = async (person: number, id: string) =>
  ((await send(person, "GET", "/home")).body as Home).notices.find(
    (one) => one.id === id
  )

it("lets only HR write, change and remove notices", async () => {
  const id = await add()
  for (const person of others) {
    const answers = [
      await send(person, "POST", "/notices", notice),
      await send(person, "PATCH", `/notices/${id}`, { title: "Other" }),
      await send(person, "DELETE", `/notices/${id}`),
    ]
    expect(answers.map(({ status }) => status)).toEqual([403, 403, 403])
  }
  expect((await read(hr, id)).title).toBe(notice.title)
})

it("shows a notice to everyone, new until they open it", async () => {
  const id = await add()
  expect((await atHome(hr, id))?.isNew).toBe(false)
  for (const person of others) {
    expect(await atHome(person, id)).toMatchObject({ isNew: true })
    expect(await read(person, id)).toMatchObject({
      ...notice,
      isShown: true,
      changedAt: null,
      writtenBy: { code: "NZ-0001" },
    })
  }

  expect((await send(3, "POST", `/notices/${id}/read`)).status).toBe(204)
  expect((await send(3, "POST", `/notices/${id}/read`)).status).toBe(204)
  expect((await atHome(3, id))?.isNew).toBe(false)
  expect((await listed(3, id))?.isNew).toBe(false)
  expect((await atHome(5, id))?.isNew).toBe(true)
})

it("leaves the home page after its last day, but stays in the list", async () => {
  const id = await add({ shownUntil: today })
  expect(await atHome(3, id)).toBeDefined()
  await db
    .update(notices)
    .set({ shownUntil: addDays(today, -1) })
    .where(eq(notices.id, id))
  expect(await atHome(3, id)).toBeUndefined()
  expect(await listed(3, id)).toMatchObject({ isShown: false, isNew: false })

  // A mistake can be corrected without a new last day.
  const same = { ...notice, shownUntil: addDays(today, -1), title: "Eid" }
  expect((await send(hr, "PATCH", `/notices/${id}`, same)).status).toBe(204)
  expect(
    await send(hr, "PATCH", `/notices/${id}`, { tellAgain: true })
  ).toEqual({
    status: 422,
    body: { error: "invalid", fields: ["shownUntil"] },
  })
  const earlier = { shownUntil: addDays(today, -2) }
  expect(await send(hr, "PATCH", `/notices/${id}`, earlier)).toEqual({
    status: 422,
    body: { error: "invalid", fields: ["shownUntil"] },
  })
})

it("is new again only when HR asks for it", async () => {
  const id = await add()
  await send(3, "POST", `/notices/${id}/read`)

  const change = (changes: Record<string, unknown>) =>
    send(hr, "PATCH", `/notices/${id}`, changes)
  const later = addDays(today, 9)
  expect((await change({ shownUntil: later })).status).toBe(204)
  expect((await read(3, id)).changedAt).toBeNull()

  expect((await change({ body: "It closes at 4 pm." })).status).toBe(204)
  const changed = await read(3, id)
  expect(changed.isNew).toBe(false)
  expect(changed.changedAt).not.toBeNull()

  expect((await change({ tellAgain: true })).status).toBe(204)
  expect((await read(3, id)).isNew).toBe(true)
  expect((await read(hr, id)).isNew).toBe(false)

  // Saving it unchanged leaves no trace.
  const before = await db.$count(activityLog)
  expect((await change({ tellAgain: false })).status).toBe(204)
  expect(await db.$count(activityLog)).toBe(before)
})

it("refuses empty words and a last day that has passed", async () => {
  const wrong = { title: " ", body: "", shownUntil: "soon" }
  expect(await send(hr, "POST", "/notices", wrong)).toEqual({
    status: 422,
    body: { error: "invalid", fields: ["title", "body", "shownUntil"] },
  })
  const past = { ...notice, shownUntil: addDays(today, -1) }
  expect((await send(hr, "POST", "/notices", past)).status).toBe(422)
})

it("removes a notice for everyone, and logs who did what", async () => {
  const id = await add({ title: "Removed later" })
  await send(3, "POST", `/notices/${id}/read`)
  expect((await send(hr, "DELETE", `/notices/${id}`)).status).toBe(204)
  expect((await send(3, "GET", `/notices/${id}`)).status).toBe(404)
  expect((await send(hr, "DELETE", `/notices/${id}`)).status).toBe(404)
  // Someone may still have it open.
  expect((await send(5, "POST", `/notices/${id}/read`)).status).toBe(204)
  expect(await db.$count(noticeReads, eq(noticeReads.noticeId, id))).toBe(0)

  const logged = await db
    .select({ action: activityLog.action, details: activityLog.details })
    .from(activityLog)
    .orderBy(activityLog.id)
  expect(
    logged
      .filter(({ details }) => (details as { id?: string }).id === id)
      .map(({ action }) => action)
  ).toEqual(["notice.added", "notice.removed"])
})

it("sends no emails", async () => {
  expect(await db.$count(emails)).toBe(0)
})
