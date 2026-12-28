import { officeToday } from "../shared/today"
import { addPunchesUntil, endOfDay } from "./fill-test-site"
import { prepare } from "./prepare"

// Each night, for the test site only: it has no device, so the made-up people
// would be absent on days when nothing is published.
await prepare(process.env.TEST_DATABASE_URL ?? "", (db) =>
  addPunchesUntil(db, endOfDay(officeToday()))
)
