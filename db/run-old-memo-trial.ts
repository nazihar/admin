import { drizzle } from "drizzle-orm/node-postgres"
import { Client } from "pg"

import { neonFiles } from "../worker/file-store"
import { CannotMove } from "./move-old-memo-app"
import { readOldApp } from "./old-memo-app"
import { removeTrial, tryOldApp } from "./old-memo-trial"

/**
 * Tries the move on the test site, with what scripts/old-server/fetch-copy.sh
 * fetched. The log is public, so it may only have counts and our own messages.
 *
 *   run-old-memo-trial.ts check | move | remove
 */

function env(name: string) {
  const value = (process.env[name] ?? "").trim()
  if (!value) throw new CannotMove(`${name} is not set.`)
  return value
}

const what = process.argv[2]
const isMadeUp = process.env.MADE_UP === "true"
let oldApp: Client | undefined
let client: Client | undefined
try {
  if (!["check", "move", "remove"].includes(what)) {
    throw new CannotMove("Choose check, move or remove.")
  }
  const context = {
    store: neonFiles({
      address: env("FILES_ADDRESS"),
      keyId: env("FILES_KEY_ID"),
      key: env("FILES_KEY"),
    }),
    secret: env("ID_ENCRYPTION_KEY"),
  }
  client = new Client({ connectionString: env("DATABASE_URL") })
  await client.connect()
  const db = drizzle({ client })

  let counts: Record<string, number>
  if (what === "remove") {
    counts = await removeTrial(db, context, { onlyMadeUp: isMadeUp })
    console.log("Removed:")
  } else {
    const email = env("TEST_ADMIN_EMAIL")
    const oldEmail = process.env.OLD_APP_EMAIL?.trim() || email
    oldApp = new Client({ connectionString: env("OLD_DATABASE_URL") })
    await oldApp.connect()
    const old = await readOldApp(oldApp, env("OLD_FILES"))
    const onlyCheck = what === "check"
    counts = await tryOldApp(
      db,
      context,
      old,
      {
        email,
        oldEmail,
        readsAll: process.env.READS_ALL === "true",
        standsIn: process.env.STANDS_IN === "true",
      },
      { onlyCheck, isMadeUp }
    )
    console.log(onlyCheck ? "Nothing was changed. This would come:" : "Moved:")
  }
  for (const [name, count] of Object.entries(counts)) {
    console.log(`  ${name}: ${count}`)
  }
} catch (error) {
  // Only our own messages are free of the values that were being saved.
  const { name, message, code, cause } = error as Error & { code?: string }
  const { code: causeCode } = (cause ?? {}) as { code?: string }
  const why =
    error instanceof CannotMove ? message : `${name} ${code ?? causeCode ?? ""}`
  console.error(`::error::Nothing was changed. ${why}`)
  process.exitCode = 1
} finally {
  await oldApp?.end()
  await client?.end()
}
