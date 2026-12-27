import { and, isNull, lt, or, sql, eq } from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-postgres"
import { Client } from "pg"

import { neonFiles } from "../worker/file-store"
import { files } from "./schema"

const env = (name: string) => (process.env[name] ?? "").trim()

/** As long as the nightly copies of the database, which can point to them. */
const daysKept = 30

/**
 * Runs every night. Deletes files that were removed a month ago, and uploads
 * that never finished. The log is public: it may only say how many.
 */
async function cleanFiles() {
  const settings = {
    address: env("FILES_ADDRESS"),
    keyId: env("FILES_KEY_ID"),
    key: env("FILES_KEY"),
  }
  if (Object.values(settings).some((value) => !value)) {
    console.log("::notice::The key for files isn't set. See docs/setup.md.")
    return
  }

  const store = neonFiles(settings)
  const client = new Client({ connectionString: env("DATABASE_URL") })
  await client.connect()
  try {
    const db = drizzle({ client })
    const old = await db
      .select({ id: files.id })
      .from(files)
      .where(
        or(
          and(
            isNull(files.storedAt),
            lt(files.createdAt, sql`now() - interval '1 day'`)
          ),
          lt(files.removedAt, sql`now() - make_interval(days => ${daysKept})`)
        )
      )
    for (const { id } of old) {
      await store.remove(id)
      await db.delete(files).where(eq(files.id, id))
    }
    console.log(`Deleted ${old.length} files.`)
  } finally {
    await client.end()
  }
}

cleanFiles().catch((error: unknown) => {
  console.error("::error::Old files could not be deleted.", {
    name: (error as Error).name,
  })
  process.exitCode = 1
})
