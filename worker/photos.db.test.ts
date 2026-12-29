import { desc, eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it } from "vitest"

import {
  addSampleData,
  noAuth,
  sampleSignIn,
  testIdentify,
} from "../db/sample-data"
import { activityLog, users } from "../db/schema"
import { freshDatabase } from "../db/test-database"
import { largestPhoto, type Photos } from "../shared/photos"
import { createApp } from "./app"

const { db, close } = await freshDatabase()
afterAll(close)
beforeAll(() => addSampleData(db))

const app = createApp({
  connectAuth: noAuth,
  identify: testIdentify,
  openDatabase: () => Promise.resolve({ db, close: () => Promise.resolve() }),
})
const env = {
  APP_ENV: "test",
  ID_ENCRYPTION_KEY: "made-up key for the tests only, long enough",
}

const hr = 1
const colleague = 2
const code = "NZ-0003"

const jpeg = (last: number) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, last])
const save = (person: number, photo: Uint8Array<ArrayBuffer> | null) =>
  app.request(
    `/api/employees/${code}/photo`,
    {
      method: photo ? "PUT" : "DELETE",
      headers: {
        "Content-Type": "image/jpeg",
        "Test-Sign-In": sampleSignIn(person),
      },
      body: photo,
    },
    env
  )
async function list(person: number) {
  const response = await app.request(
    "/api/photos",
    { headers: { "Test-Sign-In": sampleSignIn(person) } },
    env
  )
  return {
    photos: (await response.json()) as Photos,
    pass: response.headers.getSetCookie()[0].split(";")[0],
  }
}
const open = (id: string, cookie = "") =>
  app.request(`/api/photos/${id}`, { headers: { Cookie: cookie } }, env)

it("people save their own photo, and HR everyone's", async () => {
  for (const person of [colleague, 5, 6]) {
    expect((await save(person, jpeg(1))).status).toBe(403)
    expect((await save(person, null)).status).toBe(403)
  }
  expect((await save(3, jpeg(1))).status).toBe(204)
  expect((await list(colleague)).photos).toHaveProperty(code)
  expect((await save(hr, null)).status).toBe(204)
  expect((await list(hr)).photos).toEqual({})
})

it("refuses files that are too large or not a photo", async () => {
  const large = new Uint8Array(largestPhoto + 1)
  large.set(jpeg(1))
  const page = new TextEncoder().encode("<html>")
  for (const file of [large, page, new Uint8Array()]) {
    const response = await save(hr, file)
    expect(response.status).toBe(422)
    expect(await response.json()).toEqual({
      error: "invalid",
      fields: ["photo"],
    })
  }
})

it("shows everyone the newest photo, under a new address each time", async () => {
  expect((await save(hr, jpeg(1))).status).toBe(204)
  const first = (await list(colleague)).photos[code]
  expect((await save(hr, jpeg(2))).status).toBe(204)
  const { photos, pass } = await list(colleague)
  expect(photos[code]).not.toBe(first)

  const response = await open(photos[code], pass)
  expect(response.status).toBe(200)
  expect(response.headers.get("Content-Type")).toBe("image/jpeg")
  expect(response.headers.get("Cache-Control")).toContain("private")
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(jpeg(2))
  expect((await open(first, pass)).status).toBe(404)

  const [entry] = await db
    .select()
    .from(activityLog)
    .orderBy(desc(activityLog.id))
    .limit(1)
  expect(entry).toMatchObject({
    action: "employee.edited",
    details: { part: "photo" },
  })
})

it("opens photos only with a pass that the server made", async () => {
  const { photos, pass } = await list(colleague)
  const id = photos[code]
  const [name, value] = pass.split("=")
  const [userId, end, signature] = decodeURIComponent(value).split(".")
  const later = encodeURIComponent(`${userId}.${Number(end) + 1}.${signature}`)

  for (const cookie of ["", `${name}=`, `${name}=${end}`, `${name}=${later}`]) {
    const response = await open(id, cookie)
    expect(response.status).toBe(401)
    expect(response.headers.get("Cache-Control")).toBe("no-store")
  }
})

it("a pass ends with the login", async () => {
  const { photos, pass } = await list(colleague)
  const them = eq(users.email, "person2@example.com")
  await db.update(users).set({ disabledAt: new Date() }).where(them)
  expect((await open(photos[code], pass)).status).toBe(401)
  await db.update(users).set({ disabledAt: null }).where(them)
  expect((await open(photos[code], pass)).status).toBe(200)
})

it("refuses anything huge before it is read", async () => {
  const response = await save(hr, new Uint8Array(5 * 1024 * 1024 + 1))
  expect(response.status).toBe(413)
})

it("a pass ends after some hours", async () => {
  const { photos, pass } = await list(colleague)
  const [name, value] = pass.split("=")
  const end = Number(decodeURIComponent(value).split(".")[1])
  expect(end - Date.now()).toBeLessThanOrEqual(12 * 60 * 60 * 1000)

  const now = Date.now
  Date.now = () => end
  try {
    expect((await open(photos[code], `${name}=${value}`)).status).toBe(401)
  } finally {
    Date.now = now
  }
})

it("removes a photo", async () => {
  expect((await save(hr, null)).status).toBe(204)
  expect((await save(hr, null)).status).toBe(204)
  expect((await list(colleague)).photos).toEqual({})
})
