import { eq } from "drizzle-orm"
import { afterAll, expect, it } from "vitest"

import { addFirstAdmin, hasEmail } from "./prepare"
import { employees, userRoles, users } from "./schema"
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
  expect(roles.map(({ role }) => role).sort()).toEqual(["admin", "hr"])

  expect(await addFirstAdmin(db, "someone.else@office.test")).toBe(false)
  expect(await db.$count(users)).toBe(1)
  expect(await db.$count(employees)).toBe(0)
})
