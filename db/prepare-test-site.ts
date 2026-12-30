import { eq } from "drizzle-orm"

import { officeToday } from "../shared/today"
import type { Database } from "../worker/database"
import { neonFiles } from "../worker/file-store"
import type { Files } from "../worker/files"
import {
  addNotices,
  addOfficeWork,
  addPunchesUntil,
  addProjects,
  addTasks,
  endOfDay,
  fillTestSite,
} from "./fill-test-site"
import { hasEmail, prepare } from "./prepare"
import { addMemos, addMemosOfOtherKinds, addMemoTemplate } from "./sample-memos"
import { addSampleData, addSamplePunches } from "./sample-data"
import { employees, userRoles, users } from "./schema"

/**
 * Fills the test site with made-up people the first time, and gives the owner
 * a login. The log is public, so nothing here may print an address.
 */
await prepare(process.env.TEST_DATABASE_URL ?? "", async (db) => {
  if ((await db.$count(employees)) === 0) {
    await db.transaction(async (tx) => {
      await addSampleData(tx)
      await addSamplePunches(tx)
      // Nobody can sign in as them until they set a password.
      await tx.update(users).set({ authUserId: null })
    })
    console.log("Added the made-up people.")
  }

  await giveOwnerLogin(db)
  const idKey = process.env.ID_ENCRYPTION_KEY
  if (await fillTestSite(db, officeToday(), idKey)) {
    console.log("Filled the empty pages.")
  }
  if (await addNotices(db, officeToday())) console.log("Added notices.")
  if (await addOfficeWork(db, officeToday())) {
    console.log("Added office requests.")
  }
  if (await addTasks(db, officeToday())) console.log("Added tasks.")
  if (await addProjects(db, officeToday())) console.log("Added projects.")
  if (await addMemos(db, officeToday(), filesFor(idKey))) {
    console.log("Added memos.")
  }
  if (await addMemosOfOtherKinds(db, officeToday(), filesFor(idKey))) {
    console.log("Added made-up memos of the other kinds.")
  }
  if (await addMemoTemplate(db, filesFor(idKey))) {
    console.log("Added a memo template.")
  }
  await addPunchesUntil(db, endOfDay(officeToday()))
})

/** Null while the storage isn't connected. */
function filesFor(secret: string | undefined): Files | null {
  const [address, keyId, key] = ["ADDRESS", "KEY_ID", "KEY"].map((name) =>
    (process.env[`FILES_${name}`] ?? "").trim()
  )
  if (!address || !keyId || !key || !secret) return null
  return { store: neonFiles({ address, keyId, key }), secret }
}

async function giveOwnerLogin(db: Database) {
  const adminEmail = (process.env.TEST_ADMIN_EMAIL ?? "").trim()
  if (!adminEmail) {
    console.log("::notice::TEST_ADMIN_EMAIL is not set, so nobody can sign in.")
    return
  }
  if ((await db.$count(users, hasEmail(adminEmail))) > 0) return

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
}
