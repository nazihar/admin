import { afterAll, beforeAll, expect, it } from "vitest"

import { addSampleData, sampleSignIn } from "../db/sample-data"
import { backups, usageReadings } from "../db/schema"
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
  ])
  await db.insert(backups).values({ at, name: "daily-2026-12-26", size: 5 })

  const usage = await getUsage(db, await actorOf(admin))
  expect(usage.limits[0]).toMatchObject({ used: 69, readAt: at.toISOString() })
  expect(usage.lastBackup).toMatchObject({ name: "daily-2026-12-26", size: 5 })
  const home = await getHome(db, await actorOf(admin), officeToday())
  expect(home.nearLimits).toEqual([{ name: "cloudflare_requests", share: 0.7 }])
})

it("shows nobody else", async () => {
  await expect(getUsage(db, await actorOf(hr))).rejects.toThrow("not_allowed")
})
