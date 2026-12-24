import { and, asc, eq, gte, inArray } from "drizzle-orm"

import { leaveEntries, type employees } from "../db/schema"
import {
  addDays,
  addYears,
  earnedDays,
  workingDates,
  yearOf,
} from "../shared/leave-days"
import type { LeaveSettings, LeaveType } from "../shared/leave-settings"
import { officeToday } from "../shared/today"
import type { Database } from "./database"

type Person = Pick<typeof employees.$inferSelect, "id" | "joiningDate">
type EntryRow = typeof leaveEntries.$inferSelect

/** The entries that make up the balance of a type in a year. */
export const entriesOf = (
  entries: EntryRow[],
  type: Pick<LeaveType, "id" | "grant">,
  year: number
) =>
  entries.filter(
    (entry) =>
      entry.typeId === type.id &&
      // Only earned days carry over to the next year.
      (type.grant === "earned" || entry.year === year)
  )

export const balanceOf = (...of: Parameters<typeof entriesOf>) =>
  entriesOf(...of).reduce((sum, { days }) => sum + days, 0)

/**
 * Adds the days that people have gained since the last look, so no nightly job
 * is needed. Call it with the employees' rows locked. Returns all the entries
 * of each person, by their ID.
 */
export async function bringAllUpToDate(
  db: Database,
  people: Person[],
  settings: LeaveSettings,
  today: string,
  lastYear = yearOf(today)
): Promise<Map<string, EntryRow[]>> {
  const entries = new Map<string, EntryRow[]>(people.map(({ id }) => [id, []]))
  if (people.length === 0) return entries
  const collect = (rows: EntryRow[]) => {
    for (const row of rows) entries.get(row.employeeId)?.push(row)
  }

  collect(
    await db
      .select()
      .from(leaveEntries)
      .where(inArray(leaveEntries.employeeId, [...entries.keys()]))
      .orderBy(asc(leaveEntries.createdAt))
  )
  const missing = people.flatMap((person) =>
    settings.types
      .filter(({ active }) => active)
      .flatMap((type) =>
        missingGrants(
          type,
          entries.get(person.id)!,
          person,
          settings,
          today,
          lastYear
        )
      )
  )
  if (missing.length > 0) {
    collect(await db.insert(leaveEntries).values(missing).returning())
  }
  return entries
}

export async function bringUpToDate(
  db: Database,
  person: Person,
  settings: LeaveSettings,
  today: string,
  lastYear?: number
): Promise<EntryRow[]> {
  const entries = await bringAllUpToDate(
    db,
    [person],
    settings,
    today,
    lastYear
  )
  return entries.get(person.id)!
}

function missingGrants(
  type: LeaveType,
  saved: EntryRow[],
  person: Person,
  settings: LeaveSettings,
  today: string,
  lastYear: number
): (typeof leaveEntries.$inferInsert)[] {
  const { startsOn, weekend } = settings
  const hasGrant = (year: number) =>
    saved.some(
      (entry) =>
        entry.typeId === type.id &&
        entry.kind === "granted" &&
        entry.year === year
    )
  const grant = (year: number, days: number, note: string | null = null) => ({
    employeeId: person.id,
    typeId: type.id,
    kind: "granted" as const,
    year,
    days,
    note,
  })
  const firstYear = Math.max(yearOf(startsOn), yearOf(person.joiningDate))

  if (type.grant === "yearly") {
    const years = []
    for (let year = firstYear; year <= lastYear; year++) {
      if (!hasGrant(year)) years.push(grant(year, type.daysPerYear!))
    }
    return years
  }
  if (type.grant === "none") return []

  const grants = []
  const holidays = new Set(settings.holidays.map(({ date }) => date))
  let balance = balanceOf(saved, type, lastYear)
  for (let years = 1; ; years++) {
    const anniversary = addYears(person.joiningDate, years)
    if (anniversary > today) break
    if (anniversary <= startsOn || hasGrant(yearOf(anniversary))) continue

    const from = addYears(person.joiningDate, years - 1)
    const until = addDays(anniversary, -1)
    const worked = workingDates(from, until, { weekend, holidays }).length
    const room = Math.max(0, type.mostDays! - balance)
    const days = Math.min(room, earnedDays(worked, type.workDaysPerDay!))
    // Also saved when there is no room, so it isn't worked out again later.
    grants.push(
      grant(
        yearOf(anniversary),
        days,
        `${worked} working days in the year before`
      )
    )
    balance += days
  }
  return grants
}

/**
 * When HR changes the days of a yearly type, everyone who already got this
 * year's days gets the difference.
 */
export async function adjustYearlyGrants(
  db: Database,
  typeId: string,
  before: number,
  after: number,
  userId: string
): Promise<void> {
  const thisYear = yearOf(officeToday())
  const granted = await db
    .select({ employeeId: leaveEntries.employeeId, year: leaveEntries.year })
    .from(leaveEntries)
    .where(
      and(
        eq(leaveEntries.typeId, typeId),
        eq(leaveEntries.kind, "granted"),
        gte(leaveEntries.year, thisYear)
      )
    )
  if (granted.length === 0) return

  await db.insert(leaveEntries).values(
    granted.map(({ employeeId, year }) => ({
      employeeId,
      typeId,
      year,
      kind: "corrected" as const,
      days: after - before,
      note: `Days each year changed from ${before} to ${after}`,
      createdBy: userId,
    }))
  )
}
