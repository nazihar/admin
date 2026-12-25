import { eq, sql, type AnyColumn } from "drizzle-orm"

import { employees, users } from "../db/schema"
import type { UserName } from "../shared/users"
import type { Database } from "./database"

/**
 * The columns that name the person behind a login. An admin who is not an
 * employee has only an email. With a left join, name them with nameOrNull.
 */
export const userName = (person: { fullName: AnyColumn; code: AnyColumn }) => ({
  name: sql<string>`coalesce(${person.fullName}, ${users.email})`,
  code: sql<string | null>`${person.code}`,
})

export const nameOrNull = (user: UserName): UserName | null =>
  user.name ? user : null

export async function nameOfUser(
  db: Database,
  userId: string
): Promise<UserName> {
  const [user] = await db
    .select(userName(employees))
    .from(users)
    .leftJoin(employees, eq(employees.id, users.employeeId))
    .where(eq(users.id, userId))
  return user
}
