import { and, asc, desc, eq, gt, gte, lte, ne, or, sql } from "drizzle-orm"

import {
  activityLog,
  consents,
  emergencyContacts,
  employees,
  employmentTerms,
  jobHistory,
  officialIds,
  personalContacts,
  personalDetails,
  statusHistory,
  users,
} from "../db/schema"
import { recordDetails, type Home, type UpcomingDate } from "../shared/home"
import { shareUsed, usageLevels } from "../shared/limits"
import type { Actor } from "./actor"
import { currentJobs, currentStatuses } from "./current"
import type { Database } from "./database"
import { findAway } from "./leave-calendar"
import { getUsage } from "./usage"
import { busiestHour, manyReveals } from "./reveals"

const daysAhead = 30
const daysOfNews = 7

const recently = () => new Date(Date.now() - daysOfNews * 24 * 60 * 60 * 1000)

/** The day that is a number of days after a date such as 2026-01-31. */
function addDays(date: string, days: number): string {
  const day = new Date(`${date}T00:00:00Z`)
  day.setUTCDate(day.getUTCDate() + days)
  return day.toISOString().slice(0, 10)
}

/**
 * HR gets this for everyone. Other people get only the dates that they can
 * also see on a record: their own and those of the people they manage.
 */
export async function getHome(
  db: Database,
  actor: Actor,
  today: string
): Promise<Home> {
  const isHr = actor.roles.includes("hr")
  const people =
    isHr || actor.employeeId !== null ? await findPeople(db, actor, today) : []
  const until = addDays(today, daysAhead)
  const upcoming: UpcomingDate[] = people.flatMap(
    ({ employee, status, probationEnd, contractEnd }) => [
      ...(status === "probation" && probationEnd && probationEnd <= until
        ? [{ kind: "probation_ends" as const, date: probationEnd, employee }]
        : []),
      ...(contractEnd && contractEnd <= until
        ? [{ kind: "contract_ends" as const, date: contractEnd, employee }]
        : []),
    ]
  )
  if (isHr) upcoming.push(...(await plannedChanges(db, actor, today, until)))
  upcoming.sort((one, other) => one.date.localeCompare(other.date))

  const mine = people.find(({ id }) => id === actor.employeeId)
  const home: Home = {
    upcoming,
    awayToday: (await findAway(db, actor, today, today, today)).filter(
      ({ isWaiting }) => !isWaiting
    ),
    // HR adds the other details, so asking the employee would not help.
    myMissing: (mine?.missing ?? []).filter(
      (detail) => detail !== "nid" && detail !== "consent"
    ),
  }
  if (isHr) {
    home.incomplete = people
      .filter(({ id, missing }) => id !== actor.employeeId && missing.length)
      .map(({ employee, missing }) => ({ employee, missing }))
    home.contactChanges = await contactChanges(db, actor)
  }
  if (actor.roles.includes("admin")) {
    home.exports = await recentExports(db, actor)
    home.manyReveals = await peopleWithManyReveals(db, actor)
    const { limits, lastBackup } = await getUsage(db, actor)
    if (!lastBackup || isOverdue(lastBackup.at)) {
      home.missedBackup = { lastAt: lastBackup?.at ?? null }
    }
    home.nearLimits = limits
      .map(({ name, used }) => ({ name, share: shareUsed(name, used ?? 0) }))
      .filter(({ share }) => share >= usageLevels.warn)
  }
  return home
}

/** They run every night, and GitHub can start them a few hours late. */
const hoursBetweenBackups = 30

const isOverdue = (at: string) =>
  Date.now() - Date.parse(at) > hoursBetweenBackups * 60 * 60 * 1000

/** Exports by other people, newest first. */
async function recentExports(db: Database, actor: Actor) {
  const rows = await db
    .select({
      id: activityLog.id,
      name: employees.fullName,
      email: users.email,
      at: activityLog.at,
    })
    .from(activityLog)
    .innerJoin(users, eq(users.id, activityLog.actorId))
    .leftJoin(employees, eq(employees.id, users.employeeId))
    .where(
      and(
        ne(activityLog.actorId, actor.userId),
        eq(activityLog.action, "employees.exported"),
        gte(activityLog.at, recently())
      )
    )
    .orderBy(desc(activityLog.id))
  return rows.map(({ id, name, email, at }) => ({
    id,
    name: name ?? email,
    exportedAt: at.toISOString(),
  }))
}

/** Someone may be collecting ID numbers. The newest case comes first. */
async function peopleWithManyReveals(db: Database, actor: Actor) {
  const rows = await db
    .select({
      userId: users.id,
      name: employees.fullName,
      email: users.email,
      at: activityLog.at,
      number: sql<string>`${activityLog.employeeId} || ':' || (${activityLog.details}->>'field')`,
    })
    .from(activityLog)
    .innerJoin(users, eq(users.id, activityLog.actorId))
    .leftJoin(employees, eq(employees.id, users.employeeId))
    .where(
      and(
        ne(activityLog.actorId, actor.userId),
        eq(activityLog.action, "official_id.revealed"),
        gte(activityLog.at, recently())
      )
    )

  const byUser = new Map<string, typeof rows>()
  for (const row of rows) {
    const reveals = byUser.get(row.userId)
    if (reveals) reveals.push(row)
    else byUser.set(row.userId, [row])
  }
  return [...byUser.values()]
    .map((reveals) => ({ person: reveals[0], ...busiestHour(reveals) }))
    .filter(({ count }) => count >= manyReveals)
    .sort((one, other) => other.at.getTime() - one.at.getTime())
    .map(({ person, count, at }) => ({
      userId: person.userId,
      name: person.name ?? person.email,
      count,
      at: at.toISOString(),
    }))
}

async function findPeople(db: Database, actor: Actor, today: string) {
  const jobs = currentJobs(db, today)
  const statuses = currentStatuses(db, today)
  const own = actor.employeeId ?? undefined
  const hasEmergencyContact = sql<boolean>`exists (
    select 1 from ${emergencyContacts}
    where ${emergencyContacts.employeeId} = ${employees.id}
  )`
  const hasConsent = sql<boolean>`exists (
    select 1 from ${consents}
    where ${consents.employeeId} = ${employees.id}
      and ${consents.withdrawnOn} is null
  )`

  const rows = await db
    .select({
      id: employees.id,
      code: employees.code,
      fullName: employees.fullName,
      status: statuses.status,
      probationEnd: employmentTerms.probationEnd,
      contractEnd: employmentTerms.contractEnd,
      emergencyContact: hasEmergencyContact,
      dateOfBirth: sql<boolean>`${personalDetails.dateOfBirth} is not null`,
      presentAddress: sql<boolean>`${personalContacts.presentAddress} is not null`,
      nid: sql<boolean>`${officialIds.nidEncrypted} is not null`,
      consent: hasConsent,
    })
    .from(employees)
    .innerJoin(statuses, eq(statuses.employeeId, employees.id))
    .leftJoin(jobs, eq(jobs.employeeId, employees.id))
    .leftJoin(employmentTerms, eq(employmentTerms.employeeId, employees.id))
    .leftJoin(personalDetails, eq(personalDetails.employeeId, employees.id))
    .leftJoin(personalContacts, eq(personalContacts.employeeId, employees.id))
    .leftJoin(officialIds, eq(officialIds.employeeId, employees.id))
    .where(
      and(
        ne(statuses.status, "left"),
        actor.roles.includes("hr") || own === undefined
          ? undefined
          : or(eq(employees.id, own), eq(jobs.managerId, own))
      )
    )
    .orderBy(asc(employees.number))

  return rows.map((row) => ({
    id: row.id,
    status: row.status,
    probationEnd: row.probationEnd,
    contractEnd: row.contractEnd,
    employee: { code: row.code, fullName: row.fullName },
    missing: recordDetails.filter((detail) => !row[detail]),
  }))
}

/** Changes that haven't started. HR staff don't see the ones about themselves. */
async function plannedChanges(
  db: Database,
  actor: Actor,
  today: string,
  until: string
): Promise<UpcomingDate[]> {
  const employee = { code: employees.code, fullName: employees.fullName }
  const notOwn = actor.employeeId
    ? ne(employees.id, actor.employeeId)
    : undefined
  const soon = (
    column: typeof jobHistory.effectiveFrom | typeof statusHistory.effectiveFrom
  ) => and(notOwn, gt(column, today), lte(column, until))

  const jobs = await db
    .select({
      employee,
      date: jobHistory.effectiveFrom,
      joiningDate: employees.joiningDate,
    })
    .from(jobHistory)
    .innerJoin(employees, eq(employees.id, jobHistory.employeeId))
    .where(soon(jobHistory.effectiveFrom))
  const statuses = await db
    .select({
      employee,
      date: statusHistory.effectiveFrom,
      status: statusHistory.status,
      joiningDate: employees.joiningDate,
    })
    .from(statusHistory)
    .innerJoin(employees, eq(employees.id, statusHistory.employeeId))
    .where(soon(statusHistory.effectiveFrom))

  return [
    // The first job starts on the joining date, so it means that they join.
    ...jobs.map(({ joiningDate, ...change }) => ({
      ...change,
      kind:
        change.date === joiningDate
          ? ("joins" as const)
          : ("job_change" as const),
    })),
    ...statuses
      .filter(({ date, joiningDate }) => date !== joiningDate)
      .map(({ employee, date, status }) => ({
        kind: "status_change" as const,
        employee,
        date,
        status,
      })),
  ]
}

/** The latest change of each person, if they made it themselves. */
async function contactChanges(db: Database, actor: Actor) {
  const rows = await db
    .select({
      code: employees.code,
      fullName: employees.fullName,
      at: activityLog.at,
    })
    .from(activityLog)
    .innerJoin(employees, eq(employees.id, activityLog.employeeId))
    .innerJoin(
      users,
      and(
        eq(users.id, activityLog.actorId),
        eq(users.employeeId, activityLog.employeeId)
      )
    )
    .where(
      and(
        ne(activityLog.actorId, actor.userId),
        eq(activityLog.action, "employee.edited"),
        sql`${activityLog.details}->>'part' = 'emergencyContacts'`,
        gte(activityLog.at, recently())
      )
    )
    .orderBy(desc(activityLog.at))

  const latest = new Map<string, (typeof rows)[number]>()
  for (const row of rows) if (!latest.has(row.code)) latest.set(row.code, row)
  return [...latest.values()].map(({ code, fullName, at }) => ({
    employee: { code, fullName },
    changedAt: at.toISOString(),
  }))
}
