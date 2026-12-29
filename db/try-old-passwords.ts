import { sql } from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-postgres"
import { Client } from "pg"

import { neonAuth } from "../worker/neon-auth"
import { movePassword } from "./old-passwords"

/**
 * Tries on the test site whether a password of the old memo app works with
 * Neon's sign-in, which Neon doesn't promise. The account is made up, and is
 * removed again. The log is public, so it may only say what was tried.
 */

// What the old app itself made of this made-up password.
const password = "made-up old password"
const hash =
  "3aecb86e93667ad218e219d9fee71446:13cd661fdbe544afa5ced6e7a874a5dd2f74b5153e8ec3ce28a24cf2a900f66bef3388a81551fc8c444db5f5901e93a1017030a9c2fafa77d14bbeded04739ac"
// Resend takes emails to this address and shows them to nobody.
const email = `delivered+old-password-${Date.now()}@resend.dev`

const client = new Client({ connectionString: process.env.TEST_DATABASE_URL })
let step = "connect"
try {
  await client.connect()
  const db = drizzle({ client })
  const auth = neonAuth(
    process.env.TEST_NEON_AUTH_URL ?? "",
    // As AUTH_ORIGIN of the test site in wrangler.jsonc.
    "http://localhost:5173"
  )
  try {
    step = "move the password"
    const id = await movePassword(db, auth, { email, name: "Made Up", hash })
    step = "sign in"
    const signedIn = await auth.signIn(email, password)
    check("the old password works", signedIn?.person.id === id)
    check(
      "another password doesn't",
      (await auth.signIn(email, `${password}!`)) === null
    )
    if (signedIn) await auth.signOut(signedIn.token)
  } finally {
    await db.execute(sql`delete from neon_auth."user" where email = ${email}`)
  }
} catch (error) {
  const { name, code, cause } = error as Error & { code?: string }
  const { code: causeCode } = (cause ?? {}) as { code?: string }
  console.error(
    `::error::Could not ${step}: ${name} ${code ?? causeCode ?? ""}`
  )
  process.exitCode = 1
} finally {
  await client.end()
}

function check(what: string, passed: boolean) {
  console.log(passed ? `Checked: ${what}.` : `::error::Not so: ${what}`)
  if (!passed) process.exitCode = 1
}
