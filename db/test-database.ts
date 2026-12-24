import { sql } from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-postgres"
import { migrate } from "drizzle-orm/node-postgres/migrator"
import { Pool } from "pg"

/** Empties the test database, so it refuses any but a local one. */
export async function freshDatabase() {
  const url = process.env.TEST_DATABASE_URL ?? ""
  if (
    !URL.canParse(url) ||
    !["localhost", "127.0.0.1"].includes(new URL(url).hostname)
  ) {
    throw new Error("TEST_DATABASE_URL must point to a local database")
  }

  const pool = new Pool({ connectionString: url })
  const db = drizzle({ client: pool })
  await db.execute(sql`drop schema if exists drizzle cascade`)
  await db.execute(sql`drop schema public cascade`)
  await db.execute(sql`create schema public`)
  await migrate(db, { migrationsFolder: "db/migrations" })
  return { db, close: () => pool.end() }
}
