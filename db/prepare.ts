import { and, eq, isNull, sql } from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-postgres"
import { migrate } from "drizzle-orm/node-postgres/migrator"
import { Client } from "pg"

import type { Database } from "../worker/database"
import { userRoles, users } from "./schema"

export const migrationsFolder = "db/migrations"

/** Runs before a site is published. Brings its database up to date first. */
export async function prepare(
  url: string,
  work: (db: Database) => Promise<void>
) {
  const client = new Client({ connectionString: url })
  try {
    await client.connect()
    const db = drizzle({ client })
    await migrate(db, { migrationsFolder })
    console.log("The database is up to date.")
    await work(db)
  } catch (error) {
    // The log is public, and database errors can repeat the saved values.
    const { name, code, cause } = error as Error & { code?: string }
    const { code: causeCode } = (cause ?? {}) as { code?: string }
    console.error("The database could not be prepared.", {
      name,
      code: code ?? causeCode,
    })
    process.exitCode = 1
  } finally {
    await client.end().catch(() => undefined)
  }
}

export const hasEmail = (email: string) =>
  eq(sql`lower(${users.email})`, email.toLowerCase())

/**
 * Gives the owner the first login of a new site. Does nothing once any admin
 * can sign in, so a later release can't bring back someone who was removed.
 */
export async function addFirstAdmin(
  db: Database,
  email: string
): Promise<boolean> {
  const admins = await db
    .select({ id: users.id })
    .from(users)
    .innerJoin(userRoles, eq(userRoles.userId, users.id))
    .where(and(eq(userRoles.role, "admin"), isNull(users.disabledAt)))
  if (admins.length > 0) return false
  if (!email) throw new Error("ADMIN_EMAIL is missing")

  await db.transaction(async (tx) => {
    const [{ userId }] = await tx
      .insert(users)
      .values({ email })
      .returning({ userId: users.id })
    // Someone has to add the first people before there is an HR person.
    await tx.insert(userRoles).values([
      { userId, role: "hr" },
      { userId, role: "admin" },
    ])
  })
  return true
}
