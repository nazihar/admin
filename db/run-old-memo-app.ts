import { drizzle } from "drizzle-orm/node-postgres"
import { Client } from "pg"

import { neonFiles } from "../worker/file-store"
import { neonAuth } from "../worker/neon-auth"
import {
  CannotMove,
  checkOldApp,
  movePasswords,
  moveOldApp,
} from "./move-old-memo-app"
import { readOldApp } from "./old-memo-app"

/**
 * Moves what scripts/old-server/fetch-copy.sh fetched. With ONLY_CHECK it
 * changes nothing, and says what would come. The log is public, so it may only
 * have counts and our own messages.
 */

function env(name: string) {
  const value = (process.env[name] ?? "").trim()
  if (!value) throw new CannotMove(`${name} is not set.`)
  return value
}

let oldApp: Client | undefined
let client: Client | undefined
let hasMoved = false
try {
  const isCheck = process.env.ONLY_CHECK === "true"
  // Not on the test site, where everyone can read the made-up password.
  const auth =
    process.env.WITHOUT_PASSWORDS === "true"
      ? null
      : neonAuth(env("NEON_AUTH_URL"), env("AUTH_ORIGIN"))
  const context = {
    store: neonFiles({
      address: env("FILES_ADDRESS"),
      keyId: env("FILES_KEY_ID"),
      key: env("FILES_KEY"),
    }),
    secret: env("ID_ENCRYPTION_KEY"),
  }
  oldApp = new Client({ connectionString: env("OLD_DATABASE_URL") })
  client = new Client({ connectionString: env("DATABASE_URL") })
  await oldApp.connect()
  await client.connect()
  const db = drizzle({ client })
  const old = await readOldApp(oldApp, env("OLD_FILES"))

  const moved = await (isCheck ? checkOldApp : moveOldApp)(db, context, old)
  hasMoved = !isCheck
  console.log(isCheck ? "Nothing was changed. This would come:" : "Moved:")
  for (const [what, count] of Object.entries(moved)) {
    console.log(`  ${what}: ${count}`)
  }
  if (auth && !isCheck) {
    const passwords = await movePasswords(db, auth, old)
    console.log(`  passwords: ${passwords.moved}`)
    if (passwords.failed > 0) {
      console.log(
        `::warning::${passwords.failed} people set a new password with an emailed code.`
      )
    }
  }
} catch (error) {
  // Only our own messages are free of the values that were being saved.
  const { name, message, code, cause } = error as Error & { code?: string }
  const { code: causeCode } = (cause ?? {}) as { code?: string }
  const what =
    error instanceof CannotMove ? message : `${name} ${code ?? causeCode ?? ""}`
  console.error(
    `::error::${hasMoved ? "The memos came, but not every password." : "Nothing was moved."} ${what}`
  )
  process.exitCode = 1
} finally {
  await oldApp?.end()
  await client?.end()
}
