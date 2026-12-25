import { and, eq, exists, not, type SQL } from "drizzle-orm"
import type { AnyPgColumn } from "drizzle-orm/pg-core"

import { userRoles, users } from "../db/schema"
import type { Role } from "../shared/access"
import type { Database } from "./database"

/** For a query on users. */
export const hasRole = (db: Database, role: Role) =>
  exists(
    db
      .select({ id: userRoles.userId })
      .from(userRoles)
      .where(and(eq(userRoles.userId, users.id), eq(userRoles.role, role)))
  )

/** For a query on users. Admins who can stand in while everyone in HR is away. */
export const isStandIn = (db: Database) =>
  and(hasRole(db, "admin"), not(hasRole(db, "hr")))

/** For a query with a column that holds an employee's ID. */
export const isHrPerson = (db: Database, employeeId: AnyPgColumn): SQL =>
  exists(
    db
      .select({ id: users.id })
      .from(users)
      .innerJoin(userRoles, eq(userRoles.userId, users.id))
      .where(and(eq(users.employeeId, employeeId), eq(userRoles.role, "hr")))
  )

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
