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
    const before = await switchOffJit(db)
    console.log(`Compiling of questions (JIT) was ${before}, and is off.`)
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

/**
 * Postgres compiles a question that looks like a lot of work before it answers.
 * For ours that took up to 20 times as long as the answer itself. Backups don't
 * include this setting, so every publish makes sure of it. It counts for new
 * connections. Answers what it was for this one.
 */
export async function switchOffJit(db: Database): Promise<string> {
  const { rows } = (await db.execute(sql`show jit`)) as {
    rows: { jit: string }[]
  }
  await db.execute(sql`do $$ begin
    execute format('alter database %I set jit = off', current_database());
  end $$`)
  return rows[0].jit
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
