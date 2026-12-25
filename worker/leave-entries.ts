import { and, asc, eq, gte, inArray, ne, notExists } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import { employees, leaveEntries, leaveTypes } from "../db/schema"
import {
  addDays,
  addYears,
  earnedDays,
  monthsLeft,
  workingDates,
  yearlyDays,
  yearOf,
} from "../shared/leave-days"
import type { LeaveSettings, LeaveType } from "../shared/leave-settings"
import { officeToday } from "../shared/today"
import type { Database } from "./database"

type Person = Pick<typeof employees.$inferSelect, "id" | "joiningDate">
type EntryRow = typeof leaveEntries.$inferSelect
type LeaveTypeRow = typeof leaveTypes.$inferSelect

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
    const yearly = { ...type, daysPerYear: type.daysPerYear! }
    const years = []
    for (let year = firstYear; year <= lastYear; year++) {
      if (hasGrant(year)) continue
      const days = yearlyDays(yearly, person.joiningDate, year)
      const isPart = days < yearly.daysPerYear
      const note = `for ${monthsLeft(person.joiningDate)} of 12 months`
      years.push(grant(year, days, isPart ? note : null))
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
 * When HR changes a yearly type, everyone who already got this year's days gets
 * the difference.
 */
export async function adjustYearlyGrants(
  db: Database,
  before: LeaveTypeRow,
  after: LeaveTypeRow,
  userId: string
): Promise<void> {
  const { daysPerYear: from } = before
  const { daysPerYear: to } = after
  if (from === null || to === null) return
  if (from === to && before.partFirstYear === after.partFirstYear) return

  const granted = await db
    .select({
      employeeId: leaveEntries.employeeId,
      year: leaveEntries.year,
      joiningDate: employees.joiningDate,
    })
    .from(leaveEntries)
    .innerJoin(employees, eq(employees.id, leaveEntries.employeeId))
    .where(
      and(
        eq(leaveEntries.typeId, before.id),
        eq(leaveEntries.kind, "granted"),
        gte(leaveEntries.year, yearOf(officeToday()))
      )
    )
  const note =
    from !== to
      ? `Days each year changed from ${from} to ${to}`
      : after.partFirstYear
        ? "New people now get a part of the year"
        : "New people now get the whole year"
  await addDifferences(
    db,
    granted.map(({ employeeId, year, joiningDate }) => ({
      employeeId,
      typeId: before.id,
      year,
      days:
        yearlyDays({ ...after, daysPerYear: to }, joiningDate, year) -
        yearlyDays({ ...before, daysPerYear: from }, joiningDate, year),
      note,
      createdBy: userId,
    }))
  )
}

const joiningNote = "Joining date corrected"

/**
 * When HR corrects a joining date, days that were given for a part of this year
 * are counted again. A balance that was corrected in another way stays, because
 * HR may have set it by hand. Call it with the employee's row locked.
 */
export async function adjustForJoiningDate(
  db: Database,
  person: Person,
  joiningDate: string,
  userId: string
): Promise<void> {
  const others = alias(leaveEntries, "others")
  const granted = await db
    .select({ year: leaveEntries.year, type: leaveTypes })
    .from(leaveEntries)
    .innerJoin(leaveTypes, eq(leaveTypes.id, leaveEntries.typeId))
    .where(
      and(
        eq(leaveEntries.employeeId, person.id),
        eq(leaveEntries.kind, "granted"),
        eq(leaveTypes.partFirstYear, true),
        gte(leaveEntries.year, yearOf(officeToday())),
        notExists(
          db
            .select()
            .from(others)
            .where(
              and(
                eq(others.employeeId, leaveEntries.employeeId),
                eq(others.typeId, leaveEntries.typeId),
                eq(others.year, leaveEntries.year),
                eq(others.kind, "corrected"),
                ne(others.note, joiningNote)
              )
            )
        )
      )
    )
  await addDifferences(
    db,
    granted.map(({ year, type }) => {
      const yearly = { ...type, daysPerYear: type.daysPerYear! }
      return {
        employeeId: person.id,
        typeId: type.id,
        year,
        days:
          yearlyDays(yearly, joiningDate, year) -
          yearlyDays(yearly, person.joiningDate, year),
        note: joiningNote,
        createdBy: userId,
      }
    })
  )
}

async function addDifferences(
  db: Database,
  differences: Omit<typeof leaveEntries.$inferInsert, "kind">[]
) {
  const changes = differences
    .filter(({ days }) => days !== 0)
    .map((change) => ({ ...change, kind: "corrected" as const }))
  if (changes.length > 0) await db.insert(leaveEntries).values(changes)
}
