import { asc } from "drizzle-orm"
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest"

import { addSampleData } from "../db/sample-data"
import { officeSettings, punches } from "../db/schema"
import { freshDatabase } from "../db/test-database"
import type { Punch } from "../shared/punches"
import type { Database } from "./database"
import { moveWaiting, type WaitingPunches } from "./waiting-punches"

const { db, close } = await freshDatabase()
afterAll(close)
beforeAll(async () => {
  await addSampleData(db)
  await db.update(officeSettings).set({ attendanceStartsOn: "2026-03-01" })
})
beforeEach(async () => {
  await db.delete(punches)
})

/** Gives one part at a time, like a full inbox does. */
function inboxOf(...lists: Punch[][]) {
  let parts: WaitingPunches[] = lists.map((list, id) => ({
    id,
    punches: JSON.stringify(list),
  }))
  return {
    waiting: () => parts.slice(0, 1),
    forget: (ids: number[]) => {
      parts = parts.filter(({ id }) => !ids.includes(id))
    },
    count: () => parts.length,
  }
}

const saved = async () =>
  (await db.select().from(punches).orderBy(asc(punches.punchedAt))).map(
    ({ deviceNumber, punchedAt }) => [deviceNumber, punchedAt.toISOString()]
  )

it("copies everything once, from the day attendance starts", async () => {
  const morning: Punch = ["0055", "2026-03-01 09:00:00"]
  const inbox = inboxOf(
    [["55", "2026-02-28 23:59:59"], morning],
    [morning, ["55", "2026-03-01 18:00:00"]]
  )
  expect(await moveWaiting(inbox, db, 5)).toBe(true)
  expect(inbox.count()).toBe(0)
  expect(await saved()).toEqual([
    ["55", "2026-03-01T03:00:00.000Z"],
    ["55", "2026-03-01T12:00:00.000Z"],
  ])
})

it("leaves the rest for later when there is too much", async () => {
  const inbox = inboxOf(
    [["55", "2026-03-01 09:00:00"]],
    [["55", "2026-03-02 09:00:00"]]
  )
  expect(await moveWaiting(inbox, db, 1)).toBe(false)
  expect(inbox.count()).toBe(1)
  expect(await saved()).toHaveLength(1)
})

it("forgets nothing that was not saved", async () => {
  const inbox = inboxOf([["55", "2026-03-01 09:00:00"]])
  const broken = {
    insert: () => {
      throw new Error("no connection")
    },
  } as unknown as Database
  await expect(moveWaiting(inbox, broken, 1)).rejects.toThrow("no connection")
  expect(inbox.count()).toBe(1)
})
