import { and, eq } from "drizzle-orm"
import { afterAll, expect, it } from "vitest"

import { connect } from "../worker/database"
import {
  addFirstAdmin,
  giveFirstAdminEveryRole,
  hasEmail,
  switchOffJit,
} from "./prepare"
import { activityLog, employees, userRoles, users } from "./schema"
import { freshDatabase } from "./test-database"

const { db, close } = await freshDatabase()
afterAll(close)

it("gives a new site its first admin, and only the first", async () => {
  await expect(addFirstAdmin(db, "")).rejects.toThrow("ADMIN_EMAIL")

  expect(await addFirstAdmin(db, "owner@office.test")).toBe(true)
  const [owner] = await db
    .select()
    .from(users)
    .where(hasEmail("Owner@office.test"))
  const roles = await db
    .select({ role: userRoles.role })
    .from(userRoles)
    .where(eq(userRoles.userId, owner.id))
  expect(roles.map(({ role }) => role).sort()).toEqual(["admin", "hr", "it"])

  expect(await addFirstAdmin(db, "someone.else@office.test")).toBe(false)
  expect(await db.$count(users)).toBe(1)
  expect(await db.$count(employees)).toBe(0)
})

it("gives the first admin every role once, and never again", async () => {
  const email = "owner@office.test"
  const [{ id }] = await db.select().from(users).where(hasEmail(email))
  const isIt = and(eq(userRoles.userId, id), eq(userRoles.role, "it"))
  const itRoles = () => db.$count(userRoles, isIt)

  // A new site has nothing to add, and says nothing in the log.
  expect(await giveFirstAdminEveryRole(db, email)).toBe(false)
  expect(await db.$count(activityLog)).toBe(0)

  await db.delete(userRoles).where(isIt)
  expect(await giveFirstAdminEveryRole(db, "other@office.test")).toBe(false)
  expect(await giveFirstAdminEveryRole(db, "Owner@office.test")).toBe(true)
  expect(await itRoles()).toBe(1)
  expect(await db.select().from(activityLog)).toMatchObject([
    {
      actorId: null,
      action: "user.roles_changed",
      details: { userId: id, from: ["admin", "hr"], to: ["admin", "hr", "it"] },
    },
  ])

  // Taken away afterwards, it stays away.
  await db.delete(userRoles).where(isIt)
  expect(await giveFirstAdminEveryRole(db, email)).toBe(false)
  expect(await itRoles()).toBe(0)
})

it("switches off JIT for new connections", async () => {
  await switchOffJit(db)
  const next = await connect(process.env.TEST_DATABASE_URL ?? "")
  try {
    expect(await switchOffJit(next.db)).toBe("off")
  } finally {
    await next.close()
  }
})
