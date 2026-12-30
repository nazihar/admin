import { addSampleData } from "./sample-data"
import { freshDatabase } from "./test-database"

/** Empties a local database, and adds the made-up people to it. */
const { db, close } = await freshDatabase()
await addSampleData(db)
await close()
