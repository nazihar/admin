import { sql, type AnyColumn } from "drizzle-orm"

import { users } from "../db/schema"
import type { UserName } from "../shared/users"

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
