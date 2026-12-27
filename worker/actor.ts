import { and, eq, isNull } from "drizzle-orm"

import { userRoles, users } from "../db/schema"
import { managesEquipment, seesEquipment, type Viewer } from "../shared/access"
import { currentStatuses } from "./current"
import type { Database } from "./database"
import { Refusal } from "./refusal"

/** The signed-in person. userId is their row in our users table. */
export type Actor = Viewer & { userId: string }

/**
 * Finds the person behind a confirmed sign-in. Returns null for a stranger, a
 * disabled login, and someone who has left, even if their sign-in is valid.
 */
export async function findActor(
  db: Database,
  authUserId: string,
  today: string
): Promise<Actor | null> {
  const statuses = currentStatuses(db, today)
  const rows = await db
    .select({
      userId: users.id,
      employeeId: users.employeeId,
      status: statuses.status,
      role: userRoles.role,
    })
    .from(users)
    .leftJoin(userRoles, eq(userRoles.userId, users.id))
    .leftJoin(statuses, eq(statuses.employeeId, users.employeeId))
    .where(and(eq(users.authUserId, authUserId), isNull(users.disabledAt)))

  const [first] = rows
  if (!first || first.status === "left") return null
  return {
    userId: first.userId,
    employeeId: first.employeeId,
    roles: rows.flatMap((row) => (row.role ? [row.role] : [])),
  }
}

export function requireHr(actor: Actor): void {
  if (!actor.roles.includes("hr")) throw new Refusal("not_allowed")
}

/** For settings without personal details that a form about a person needs. */
export function requireHrOrAdmin(actor: Actor): void {
  if (!actor.roles.includes("admin")) requireHr(actor)
}

export function requireAdmin(actor: Actor): void {
  if (!actor.roles.includes("admin")) throw new Refusal("not_allowed")
}

export function requireSeesEquipment(actor: Actor): void {
  if (!seesEquipment(actor)) throw new Refusal("not_allowed")
}

export function requireManagesEquipment(actor: Actor): void {
  if (!managesEquipment(actor)) throw new Refusal("not_allowed")
}
