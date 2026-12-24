import { desc, sql, type SQL } from "drizzle-orm"

import { jobHistory, statusHistory } from "../db/schema"
import type { Database } from "./database"

// The entry in force on a day: the latest one that has started. Someone who
// joins in the future has only later entries, so their first one is used.
const nearest = (
  column: typeof jobHistory.effectiveFrom | typeof statusHistory.effectiveFrom,
  today: string
): SQL[] => [
  desc(sql`${column} <= ${today}::date`),
  sql`abs(${column} - ${today}::date)`,
]

export function currentJobs(db: Database, today: string) {
  return db
    .selectDistinctOn([jobHistory.employeeId])
    .from(jobHistory)
    .orderBy(jobHistory.employeeId, ...nearest(jobHistory.effectiveFrom, today))
    .as("current_jobs")
}

export function currentStatuses(db: Database, today: string) {
  return db
    .selectDistinctOn([statusHistory.employeeId])
    .from(statusHistory)
    .orderBy(
      statusHistory.employeeId,
      ...nearest(statusHistory.effectiveFrom, today)
    )
    .as("current_statuses")
}
