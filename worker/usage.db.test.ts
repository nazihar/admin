import { afterAll, beforeAll, expect, it } from "vitest"

import { addSampleData, sampleSignIn } from "../db/sample-data"
import {
  attachedFiles,
  backups,
  employeeDocuments,
  files,
  notices,
  usageReadings,
} from "../db/schema"
import { freshDatabase } from "../db/test-database"
import { officeToday } from "../shared/today"
import { findActor } from "./actor"
import { getHome } from "./home"
import { getUsage } from "./usage"

const { db, close } = await freshDatabase()
afterAll(close)
beforeAll(() => addSampleData(db))

const actorOf = async (person: number) =>
  (await findActor(db, sampleSignIn(person), officeToday()))!
const hr = 1
const admin = 6

it("shows admins the latest reading, and warns from 70%", async () => {
  expect((await getUsage(db, await actorOf(admin))).limits[0]).toEqual({
    name: "neon_hours",
    used: null,
    readAt: null,
  })
  const at = new Date("2026-12-25T18:30:00.000Z")
  await db.insert(usageReadings).values([
    { name: "neon_hours", used: 90, readAt: new Date("2026-12-24T18:30:00Z") },
    { name: "neon_hours", used: 69, readAt: at },
    { name: "cloudflare_requests", used: 70_000, readAt: at },
    { name: "cloudflare_time", used: 125, readAt: at },
    { name: "cloudflare_stopped", used: 3, readAt: at },
  ])
  await db.insert(backups).values({ at, name: "daily-2026-12-26", size: 5 })

  const usage = await getUsage(db, await actorOf(admin))
  expect(usage.limits[0]).toMatchObject({ used: 69, readAt: at.toISOString() })
  expect(usage.lastBackup).toMatchObject({ name: "daily-2026-12-26", size: 5 })
  const home = await getHome(db, await actorOf(admin), officeToday())
  expect(home.nearLimits).toEqual([
    { name: "cloudflare_requests", share: 0.7 },
    { name: "cloudflare_stopped", share: 3 },
  ])
})

it("shows nobody else", async () => {
  await expect(getUsage(db, await actorOf(hr))).rejects.toThrow("not_allowed")
})

it("tells how much space each feature uses, without names", async () => {
  const { userId, employeeId } = await actorOf(hr)
  const add = async (size: number, removedAt: Date | null = null) => {
    const [file] = await db
      .insert(files)
      .values({
        name: "Private name.pdf",
        type: "application/pdf",
        size,
        fingerprint: "0".repeat(64),
        keyEncrypted: Buffer.from("made up"),
        addedBy: userId,
        storedAt: new Date(),
        removedAt,
      })
      .returning({ id: files.id })
    return file.id
  }
  const document = { employeeId: employeeId!, kind: "nid" as const }
  for (const fileId of [await add(10), await add(20), await add(5, new Date())])
    await db.insert(employeeDocuments).values({ ...document, fileId })
  const [notice] = await db
    .insert(notices)
    .values({
      title: "a",
      body: "b",
      shownUntil: "2030-01-01",
      writtenBy: userId,
    })
    .returning({ id: notices.id })
  await db
    .insert(attachedFiles)
    .values({ fileId: await add(25), noticeId: notice.id })

  const usage = (await getUsage(db, await actorOf(admin))).files
  expect(usage.places).toEqual([
    { place: "document", count: 2, size: 30 },
    { place: "notice", count: 1, size: 25 },
    { place: "removed", count: 1, size: 5 },
  ])
  expect(usage.largest.map(({ place, size }) => [place, size])).toEqual([
    ["notice", 25],
    ["document", 20],
    ["document", 10],
  ])
  expect(JSON.stringify(usage)).not.toContain("Private")
})
