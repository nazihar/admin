import { and, eq, isNull, sql } from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-postgres"
import { migrate } from "drizzle-orm/node-postgres/migrator"
import { Client } from "pg"

import type { Database } from "../worker/database"
import { activityLog, roleEnum, userRoles, users } from "./schema"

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
    // Someone has to do all of the work until there are other people for it.
    await tx
      .insert(userRoles)
      .values(roleEnum.enumValues.map((role) => ({ userId, role })))
  })
  return true
}

/**
 * Gives the first login the roles it doesn't have yet, because nobody can
 * change their own. Only until its roles have changed once, by this or by an
 * admin, so a later release can't bring back a role that was taken away.
 */
export async function giveFirstAdminEveryRole(
  db: Database,
  email: string
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [first] = await tx
      .select({ id: users.id, employeeId: users.employeeId })
      .from(users)
      .innerJoin(userRoles, eq(userRoles.userId, users.id))
      .where(
        and(
          hasEmail(email),
          eq(userRoles.role, "admin"),
          isNull(users.disabledAt)
        )
      )
      .for("update", { of: users })
    if (!first) return false

    const changes = await tx.$count(
      activityLog,
      and(
        eq(activityLog.action, "user.roles_changed"),
        eq(sql`${activityLog.details}->>'userId'`, first.id)
      )
    )
    if (changes > 0) return false

    const from = (
      await tx.select().from(userRoles).where(eq(userRoles.userId, first.id))
    ).map(({ role }) => role)
    const missing = roleEnum.enumValues.filter((role) => !from.includes(role))
    if (missing.length === 0) return false

    await tx
      .insert(userRoles)
      .values(missing.map((role) => ({ userId: first.id, role })))
    await tx.insert(activityLog).values({
      action: "user.roles_changed",
      employeeId: first.employeeId,
      details: {
        userId: first.id,
        from: from.sort(),
        to: [...from, ...missing].sort(),
      },
    })
    return true
  })
}
