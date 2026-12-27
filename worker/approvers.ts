import { and, eq, isNull, ne, or, sql } from "drizzle-orm"
import type { AnyPgColumn } from "drizzle-orm/pg-core"

import { users } from "../db/schema"
import type { Actor } from "./actor"
import { currentJobs, currentStatuses } from "./current"
import type { Database } from "./database"
import { hasRole, isInHr, isStandIn } from "./has-role"
import { canDecideAsHr } from "./requests"

export const isAwayOn = (
  employeeId: AnyPgColumn,
  today: string,
  /** Someone with half a day of leave still works that day. */
  { onlyWholeDays = false } = {}
) =>
  sql<boolean>`exists (
    select 1 from requests as away
    join leave_requests as away_dates on away_dates.request_id = away.id
    where away.employee_id = ${employeeId}
      and away.status = 'approved'
      and ${today}::date between away_dates.starts_on and away_dates.ends_on
      ${onlyWholeDays ? sql`and away_dates.half_day is null` : sql``}
  )`

/** Who answers the leave and attendance requests of each person. */
export function approversOf(db: Database, today: string) {
  const jobs = currentJobs(db, today)
  const statuses = currentStatuses(db, today)
  return db
    .select({
      employeeId: jobs.employeeId,
      managerId: jobs.managerId,
      canManagerAnswer: sql<boolean>`coalesce(
        ${users.id} is not null
        and ${users.disabledAt} is null
        and ${statuses.status} <> 'left'
        and not ${isAwayOn(jobs.managerId, today)}, false)`.as(
        "can_manager_answer"
      ),
    })
    .from(jobs)
    .leftJoin(users, eq(users.employeeId, jobs.managerId))
    .leftJoin(statuses, eq(statuses.employeeId, jobs.managerId))
    .as("approvers")
}

/**
 * Whether everyone in HR who can sign in is on leave today. Then an admin
 * answers leave and attendance requests for them, but no other requests.
 */
export async function isHrAway(db: Database, today: string): Promise<boolean> {
  const statuses = currentStatuses(db, today)
  const people = await db
    .select({ isAway: isAwayOn(users.employeeId, today) })
    .from(users)
    .leftJoin(statuses, eq(statuses.employeeId, users.employeeId))
    .where(
      and(
        hasRole(db, "hr"),
        isNull(users.disabledAt),
        or(isNull(statuses.status), ne(statuses.status, "left"))
      )
    )
  return people.length > 0 && people.every(({ isAway }) => isAway)
}

export const standsInForHr = async (
  db: Database,
  actor: Actor,
  today: string
): Promise<boolean> =>
  actor.roles.includes("admin") && (await isHrAway(db, today))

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
        // An admin answers for people in HR, or while HR is away.
        (await isInHr(db, employeeId))
          ? or(hasRole(db, "hr"), hasRole(db, "admin"))
          : userId && (await isHrAway(db, today))
            ? isStandIn(db)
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
  return (
    (await canDecideAsHr(db, actor, employeeId)) ||
    standsInForHr(db, actor, today)
  )
}
