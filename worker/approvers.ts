import { and, eq, isNull, ne, or, sql } from "drizzle-orm"

import { users } from "../db/schema"
import type { Actor } from "./actor"
import { currentJobs, currentStatuses } from "./current"
import type { Database } from "./database"
import { hasRole } from "./has-role"
import { canDecideAsHr } from "./requests"

/** Who answers the leave and attendance requests of each person. */
export function approversOf(db: Database, today: string) {
  const jobs = currentJobs(db, today)
  const statuses = currentStatuses(db, today)
  const isManagerAway = sql<boolean>`exists (
    select 1 from requests as away
    join leave_requests as away_dates on away_dates.request_id = away.id
    where away.employee_id = ${jobs.managerId}
      and away.status = 'approved'
      and ${today}::date between away_dates.starts_on and away_dates.ends_on
  )`
  return db
    .select({
      employeeId: jobs.employeeId,
      managerId: jobs.managerId,
      canManagerAnswer: sql<boolean>`coalesce(
        ${users.id} is not null
        and ${users.disabledAt} is null
        and ${statuses.status} <> 'left'
        and not ${isManagerAway}, false)`.as("can_manager_answer"),
    })
    .from(jobs)
    .leftJoin(users, eq(users.employeeId, jobs.managerId))
    .leftJoin(statuses, eq(statuses.employeeId, jobs.managerId))
    .as("approvers")
}

export async function isInHr(
  db: Database,
  employeeId: string
): Promise<boolean> {
  const [user] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.employeeId, employeeId), hasRole(db, "hr")))
  return user !== undefined
}

/**
 * Whether anyone can answer for HR about this person, besides the user who
 * already gives the manager's answer. In a small office there may be no one.
 */
export async function hasOtherHr(
  db: Database,
  employeeId: string,
  userId: string | null,
  today: string
): Promise<boolean> {
  const statuses = currentStatuses(db, today)
  const [other] = await db
    .select({ id: users.id })
    .from(users)
    .leftJoin(statuses, eq(statuses.employeeId, users.employeeId))
    .where(
      and(
        userId ? ne(users.id, userId) : undefined,
        or(isNull(users.employeeId), ne(users.employeeId, employeeId)),
        isNull(users.disabledAt),
        or(isNull(statuses.status), ne(statuses.status, "left")),
        // An admin answers only for people in HR.
        (await isInHr(db, employeeId))
          ? or(hasRole(db, "hr"), hasRole(db, "admin"))
          : hasRole(db, "hr")
      )
    )
    .limit(1)
  return other !== undefined
}

/** The person's own manager decides, and HR steps in when needed. */
export async function canDecideForTeam(
  db: Database,
  actor: Actor,
  employeeId: string,
  today: string
): Promise<boolean> {
  if (actor.employeeId === employeeId) return false
  if (actor.employeeId) {
    const jobs = currentJobs(db, today)
    const [job] = await db
      .select({ managerId: jobs.managerId })
      .from(jobs)
      .where(eq(jobs.employeeId, employeeId))
    if (job?.managerId === actor.employeeId) return true
  }
  return canDecideAsHr(db, actor, employeeId)
}
