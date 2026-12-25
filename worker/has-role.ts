import { and, eq, exists } from "drizzle-orm"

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
