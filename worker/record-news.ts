import { and, desc, eq, lt, type SQL } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import {
  departments,
  designations,
  employees,
  jobHistory,
  users,
} from "../db/schema"
import type { Database } from "./database"
import type { Context } from "./editing"
import { hrFor } from "./emails"
import { tell, type NewsToTell } from "./news"

// What the bell says about employee records.

export const recordPath = (code: string) => `/employees/${code}`

const changedParts = {
  personalContact: "contact details",
  personal: "personal details",
  emergencyContacts: "emergency contacts",
  photo: "photo",
}

/**
 * HR hears what people change on their own record, and people hear what HR
 * changes on theirs. It never says what the new values are.
 */
export async function tellRecordChanged(
  db: Database,
  { actor, today, code }: Context,
  employeeId: string,
  part: string
): Promise<void> {
  if (!Object.hasOwn(changedParts, part)) return
  const words = changedParts[part as keyof typeof changedParts]
  const isOwn = employeeId === actor.employeeId
  await tell(
    db,
    today,
    isOwn
      ? await hrFor(db, today, employeeId, undefined, false)
      : eq(users.employeeId, employeeId),
    {
      kind: isOwn ? "own_details_changed" : "details_changed",
      by: actor.userId,
      text: `changed ${isOwn ? "their" : "your"} ${words}`,
      path: recordPath(code),
      // A new photo doesn't hide a new address.
      isPerText: true,
    }
  )
}

/**
 * New jobs that started on this day, which is never told before. HR may also
 * write one down afterwards, for one person.
 */
export async function tellStartedJobs(
  db: Database,
  today: string,
  day: string,
  only?: SQL
): Promise<void> {
  const manager = alias(employees, "manager")
  const started = await db
    .select({
      job: jobHistory,
      name: employees.fullName,
      code: employees.code,
      designation: designations.name,
      department: departments.name,
      manager: manager.fullName,
    })
    .from(jobHistory)
    .innerJoin(employees, eq(employees.id, jobHistory.employeeId))
    .innerJoin(designations, eq(designations.id, jobHistory.designationId))
    .innerJoin(departments, eq(departments.id, jobHistory.departmentId))
    .leftJoin(manager, eq(manager.id, jobHistory.managerId))
    .where(and(eq(jobHistory.effectiveFrom, day), only))
  for (const { job, name, code, ...now } of started) {
    // The first job is no news for someone who joins.
    const [before] = await db
      .select()
      .from(jobHistory)
      .where(
        and(
          eq(jobHistory.employeeId, job.employeeId),
          lt(jobHistory.effectiveFrom, day)
        )
      )
      .orderBy(desc(jobHistory.effectiveFrom))
      .limit(1)
    if (!before) continue

    const hasNewManager = before.managerId !== job.managerId
    const hasNewJob =
      before.designationId !== job.designationId ||
      before.departmentId !== job.departmentId
    const send = (who: SQL, text: string, detail: string | null = null) =>
      tell(db, today, who, {
        kind: "job_started",
        by: null,
        text,
        detail,
        path: recordPath(code),
      } satisfies NewsToTell)

    await send(
      eq(users.employeeId, job.employeeId),
      hasNewJob
        ? "Your new job has started"
        : hasNewManager
          ? "Your manager has changed"
          : "Your job details have changed",
      hasNewManager && now.manager
        ? `${now.designation}, ${now.department}. Your manager is ${now.manager}`
        : `${now.designation}, ${now.department}`
    )
    if (!hasNewManager) continue
    if (job.managerId) {
      await send(
        eq(users.employeeId, job.managerId),
        `${name} reports to you now`
      )
    }
    if (before.managerId) {
      await send(
        eq(users.employeeId, before.managerId),
        `${name} doesn't report to you anymore`
      )
    }
  }
}
