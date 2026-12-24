import { and, asc, between, eq, gte, inArray, lte } from "drizzle-orm"
import { z } from "zod"

import {
  employees,
  holidays,
  leaveRequests,
  leaveTypes,
  requests,
} from "../db/schema"
import type { Away, LeaveMonth } from "../shared/leave-calendar"
import { addDays } from "../shared/leave-days"
import type { Actor } from "./actor"
import { currentJobs } from "./current"
import type { Database } from "./database"
import { parseInput } from "./input"

/** The days of the weeks around the month are also on the calendar. */
const daysAround = 7

const query = z.strictObject({
  month: z.string().regex(/^\d{4}-(0\d|1[0-2])$/),
})

export async function getLeaveMonth(
  db: Database,
  actor: Actor,
  today: string,
  input: unknown
): Promise<LeaveMonth> {
  const { month } = parseInput(query, input)
  const from = addDays(`${month}-01`, -daysAround)
  const to = addDays(`${month}-01`, 31 + daysAround)
  return {
    away: await findAway(db, actor, today, from, to),
    holidays: await db
      .select()
      .from(holidays)
      .where(between(holidays.date, from, to))
      .orderBy(asc(holidays.date)),
  }
}

/**
 * Who is away between two dates. HR sees everyone. Other people see their team:
 * themselves, their manager, those with the same manager, and those they manage.
 */
export async function findAway(
  db: Database,
  actor: Actor,
  today: string,
  from: string,
  to: string
): Promise<Away[]> {
  const isHr = actor.roles.includes("hr")
  const own = actor.employeeId
  if (!isHr && own === null) return []

  const jobs = currentJobs(db, today)
  const [ownJob] = own
    ? await db
        .select({ managerId: jobs.managerId })
        .from(jobs)
        .where(eq(jobs.employeeId, own))
    : []
  const ownManager = ownJob?.managerId ?? null

  const rows = await db
    .select({
      requestId: requests.id,
      status: requests.status,
      employeeId: employees.id,
      managerId: jobs.managerId,
      code: employees.code,
      fullName: employees.fullName,
      typeName: leaveTypes.name,
      startsOn: leaveRequests.startsOn,
      endsOn: leaveRequests.endsOn,
      halfDay: leaveRequests.halfDay,
    })
    .from(requests)
    .innerJoin(leaveRequests, eq(leaveRequests.requestId, requests.id))
    .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.typeId))
    .innerJoin(employees, eq(employees.id, requests.employeeId))
    .leftJoin(jobs, eq(jobs.employeeId, employees.id))
    .where(
      and(
        inArray(requests.status, ["approved", "pending"]),
        lte(leaveRequests.startsOn, to),
        gte(leaveRequests.endsOn, from)
      )
    )
    .orderBy(asc(leaveRequests.startsOn), asc(employees.number))

  return rows.flatMap((row) => {
    const seesAll =
      isHr || row.employeeId === own || (own !== null && row.managerId === own)
    const isTeammate =
      ownManager !== null &&
      (row.employeeId === ownManager || row.managerId === ownManager)
    const isWaiting = row.status === "pending"
    if (!seesAll && (!isTeammate || isWaiting)) return []
    return {
      requestId: row.requestId,
      employee: { code: row.code, fullName: row.fullName },
      startsOn: row.startsOn,
      endsOn: row.endsOn,
      halfDay: row.halfDay,
      typeName: seesAll ? row.typeName : null,
      isWaiting,
    }
  })
}
