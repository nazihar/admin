import { addSampleData, addSamplePunches, giveRole } from "../db/sample-data"
import { freshDatabase } from "../db/test-database"

/** Fills the local database with made-up people before the browser tests. */
export default async function prepare() {
  const { db, close } = await freshDatabase()
  await addSampleData(db)
  await addSamplePunches(db)
  await giveRole(db, 2, "it")
  await close()
}
