import { and, eq, inArray, ne } from "drizzle-orm"

import { employees } from "../db/schema"
import { currentStatuses } from "./current"
import type { Database } from "./database"
import { Refusal } from "./refusal"

/** Finds people who work here now. Naming anyone else is refused. */
export async function findPeople(
  db: Database,
  wanted: string[],
  today: string,
  field: string
): Promise<string[]> {
  const unique = [...new Set(wanted)]
  if (unique.length === 0) return []
  const statuses = currentStatuses(db, today)
  const people = await db
    .select({ id: employees.id })
    .from(employees)
    .innerJoin(statuses, eq(statuses.employeeId, employees.id))
    .where(and(inArray(employees.code, unique), ne(statuses.status, "left")))
  if (people.length !== unique.length) throw new Refusal("invalid", [field])
  return people.map(({ id }) => id)
}

/** Those of them who work here now. */
export async function stillWorking(
  db: Database,
  ids: string[],
  today: string
): Promise<Set<string>> {
  if (ids.length === 0) return new Set()
  const statuses = currentStatuses(db, today)
  const people = await db
    .select({ id: statuses.employeeId })
    .from(statuses)
    .where(and(inArray(statuses.employeeId, ids), ne(statuses.status, "left")))
  return new Set(people.map(({ id }) => id))
}
