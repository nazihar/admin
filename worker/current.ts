import { desc, eq, sql, type SQL } from "drizzle-orm"

import { jobHistory, statusHistory } from "../db/schema"
import type { Database } from "./database"

// The entry in force on a day: the latest one that has started. Someone who
// joins in the future has only later entries, so their first one is used.
export const nearest = (
  column: typeof jobHistory.effectiveFrom | typeof statusHistory.effectiveFrom,
  day: string | SQL
): SQL[] => [
  desc(sql`${column} <= ${day}::date`),
  sql`abs(${column} - ${day}::date)`,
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

/** Whether anyone reports to this person now. */
export async function managesSomeone(
  db: Database,
  employeeId: string | null,
  today: string
): Promise<boolean> {
  if (employeeId === null) return false
  const jobs = currentJobs(db, today)
  const [report] = await db
    .select({ employeeId: jobs.employeeId })
    .from(jobs)
    .where(eq(jobs.managerId, employeeId))
    .limit(1)
  return report !== undefined
}
