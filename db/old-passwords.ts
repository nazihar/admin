import { sql } from "drizzle-orm"

import type { AuthService } from "../worker/auth-service"
import type { Database } from "../worker/database"

/** How the old memo app keeps a password: a salt and its scrypt hash. */
const oldHash = /^[0-9a-f]{32}:[0-9a-f]{128}$/

type OldLogin = { email: string; name: string; hash: string }

/**
 * Lets someone sign in here with their password from the old memo app. Neon's
 * sign-in keeps passwords in the same way, so the hash itself can move, and
 * nobody ever sees the password. Gives the ID of their account.
 *
 * Only for people whose address the old app has checked, and who never signed
 * in here: it replaces the password of the account and ends its sessions, in
 * case someone else made one with their address.
 */
export async function movePassword(
  db: Database,
  auth: Pick<AuthService, "createAccount">,
  { email, name, hash }: OldLogin
): Promise<string> {
  if (!oldHash.test(hash)) throw new Error("Not a password of the old app")
  await auth.createAccount(email, name)

  return db.transaction(async (tx) => {
    const { rows } = (await tx.execute(sql`
      update neon_auth."user" set "emailVerified" = true
      where lower(email) = lower(${email})
      returning id::text as id
    `)) as unknown as { rows: { id: string }[] }
    if (rows.length !== 1) throw new Error("The account wasn't made")
    const [{ id }] = rows
    const { rowCount } = (await tx.execute(sql`
      update neon_auth.account set password = ${hash}
      where "userId"::text = ${id} and "providerId" = 'credential'
    `)) as unknown as { rowCount: number }
    if (rowCount !== 1) throw new Error("The account has no password")
    await tx.execute(
      sql`delete from neon_auth.session where "userId"::text = ${id}`
    )
    return id
  })
}
