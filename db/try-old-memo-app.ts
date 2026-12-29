import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { drizzle } from "drizzle-orm/node-postgres"
import { Client } from "pg"

import { neonFiles } from "../worker/file-store"
import { CannotMove, moveOldApp } from "./move-old-memo-app"
import { readOldApp } from "./old-memo-app"
import { makeOldApp } from "./sample-old-memo-app"

/**
 * Tries the move on the test site: makes a copy of the old app with made-up
 * memos in an empty database, then moves them. Their people are some of the
 * test site's own. The owner is the one who signs last. Passwords stay out,
 * because everyone can read the made-up one here. The log is public.
 */

const env = (name: string) => (process.env[name] ?? "").trim()

const oldApp = new Client({ connectionString: env("OLD_DATABASE_URL") })
const client = new Client({ connectionString: env("TEST_DATABASE_URL") })
try {
  await oldApp.connect()
  const folder = await mkdtemp(join(tmpdir(), "old-memo-app-"))
  const [writer, first, owner, third] = [3, 4, 1, 8].map(
    (person) => `person${person}@example.com`
  )
  await makeOldApp(oldApp, folder, [
    writer,
    first,
    owner,
    third,
    "stranger@example.com",
  ])

  await client.connect()
  const store = neonFiles({
    address: env("FILES_ADDRESS"),
    keyId: env("FILES_KEY_ID"),
    key: env("FILES_KEY"),
  })
  const moved = await moveOldApp(
    drizzle({ client }),
    { store, secret: env("ID_ENCRYPTION_KEY") },
    await readOldApp(oldApp, folder)
  )
  for (const [what, count] of Object.entries(moved)) {
    console.log(`${what}: ${count}`)
  }
} catch (error) {
  // Only our own messages are free of the values that were being saved.
  const { name, message, code, cause } = error as Error & { code?: string }
  const { code: causeCode } = (cause ?? {}) as { code?: string }
  const what =
    error instanceof CannotMove ? message : `${name} ${code ?? causeCode ?? ""}`
  console.error(`::error::Nothing was moved. ${what}`)
  process.exitCode = 1
} finally {
  await oldApp.end()
  await client.end()
}
