import { eq, sql } from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-postgres"
import { migrate } from "drizzle-orm/node-postgres/migrator"
import { Client } from "pg"

import { addSampleData, addSamplePunches } from "./sample-data"
import { employees, userRoles, users } from "./schema"

/**
 * Before the test site is published: brings its database up to date, fills it
 * with made-up people the first time, and gives the owner a login. The log is
 * public, so nothing here may print an address or a connection string.
 */
async function prepare(url: string, adminEmail: string) {
  const client = new Client({ connectionString: url })
  await client.connect()
  const db = drizzle({ client })
  try {
    await migrate(db, { migrationsFolder: "db/migrations" })
    console.log("The database is up to date.")

    if ((await db.$count(employees)) === 0) {
      await db.transaction(async (tx) => {
        await addSampleData(tx)
        await addSamplePunches(tx)
        // Nobody can sign in as them until they set a password.
        await tx.update(users).set({ authUserId: null })
      })
      console.log("Added the made-up people.")
    }

    if (!adminEmail) {
      console.log(
        "::notice::TEST_ADMIN_EMAIL is not set, so nobody can sign in."
      )
      return
    }
    const isTheirs = eq(sql`lower(${users.email})`, adminEmail.toLowerCase())
    if ((await db.$count(users, isTheirs)) > 0) return

    // The first made-up person is the HR manager.
    await db.transaction(async (tx) => {
      const [{ userId }] = await tx
        .select({ userId: users.id })
        .from(users)
        .innerJoin(employees, eq(employees.id, users.employeeId))
        .orderBy(employees.number)
        .limit(1)
      await tx
        .update(users)
        .set({ email: adminEmail, authUserId: null })
        .where(eq(users.id, userId))
      await tx
        .insert(userRoles)
        .values([
          { userId, role: "hr" },
          { userId, role: "admin" },
        ])
        .onConflictDoNothing()
    })
    console.log("Gave the owner a login.")
  } finally {
    await client.end()
  }
}

prepare(
  process.env.TEST_DATABASE_URL ?? "",
  (process.env.TEST_ADMIN_EMAIL ?? "").trim()
).catch((error: unknown) => {
  // Database errors can repeat the values that were being saved.
  const { name, code, cause } = error as Error & { code?: string }
  const { code: causeCode } = (cause ?? {}) as { code?: string }
  console.error("The test database could not be prepared.", {
    name,
    code: code ?? causeCode,
  })
  process.exitCode = 1
})
