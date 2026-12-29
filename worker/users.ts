import { and, asc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm"
import { z } from "zod"

import {
  activityLog,
  employees,
  signInTries,
  userRoles,
  users,
} from "../db/schema"
import type { Role } from "../shared/access"
import type { LoginState, UserEntry } from "../shared/users"
import { roles } from "../shared/users"
import { requireAdmin, requireHr, type Actor } from "./actor"
import { currentStatuses } from "./current"
import type { Database } from "./database"
import { emailInvitations, emailNewAddress, emailOldAddress } from "./emails"
import { hasRole } from "./has-role"
import { explainRefusals, parseInput } from "./input"
import { tell } from "./news"
import { recordPath } from "./record-news"
import { Refusal } from "./refusal"
import { nameOfUser } from "./user-name"

type Context = { db: Database; actor: Actor; today: string }

function loginState(
  user: Pick<typeof users.$inferSelect, "authUserId" | "disabledAt"> | null
): LoginState {
  if (!user) return "none"
  if (user.disabledAt) return "disabled"
  return user.authUserId ? "active" : "invited"
}

/** Everyone who works here, and admins who are not employees. */
export async function listUsers({
  db,
  actor,
  today,
}: Context): Promise<UserEntry[]> {
  requireAdmin(actor)

  const statuses = currentStatuses(db, today)
  const rows = await db
    .select({
      employee: {
        id: employees.id,
        code: employees.code,
        fullName: employees.fullName,
        companyEmail: employees.companyEmail,
      },
      user: {
        id: users.id,
        email: users.email,
        authUserId: users.authUserId,
        disabledAt: users.disabledAt,
      },
    })
    .from(employees)
    .fullJoin(users, eq(users.employeeId, employees.id))
    .leftJoin(statuses, eq(statuses.employeeId, employees.id))
    .where(or(isNull(statuses.status), ne(statuses.status, "left")))
    .orderBy(asc(employees.number), asc(users.email))
  const roleRows = await db.select().from(userRoles).orderBy(userRoles.role)

  return rows.flatMap(({ employee, user }) => {
    const id = employee?.id ?? user?.id
    const email = user?.email ?? employee?.companyEmail
    if (!id || !email) return []
    return {
      id,
      name: employee?.fullName ?? email,
      email,
      companyEmail: employee?.companyEmail ?? null,
      code: employee?.code ?? null,
      login: loginState(user),
      roles: roleRows
        .filter(({ userId }) => userId === user?.id)
        .map(({ role }) => role),
      isMe: user?.id === actor.userId,
    }
  })
}

/** Lets an employee sign in with their company email. */
export async function giveLogin(
  { db, actor, today }: Context,
  employeeId: string
): Promise<void> {
  requireAdmin(actor)

  await explainRefusals(
    db.transaction(async (tx) => {
      const statuses = currentStatuses(tx, today)
      const [employee] = await tx
        .select({ email: employees.companyEmail, status: statuses.status })
        .from(employees)
        .innerJoin(statuses, eq(statuses.employeeId, employees.id))
        .where(eq(employees.id, employeeId))
      if (!employee || employee.status === "left") {
        throw new Refusal("not_found")
      }

      // An admin who wasn't an employee yet keeps their login and roles.
      const joined = await tx
        .update(users)
        .set({ employeeId })
        .where(and(isNull(users.employeeId), hasEmail(employee.email)))
        .returning({ id: users.id })
      if (joined.length === 0) {
        await createLogins(tx, actor, today, [
          { employeeId, email: employee.email },
        ])
      } else {
        await logInvited(tx, actor, [employeeId])
      }
    })
  )
}

const hasEmail = (...emails: string[]) =>
  inArray(
    sql`lower(${users.email})`,
    emails.map((email) => email.toLowerCase())
  )

const logInvited = (tx: Database, actor: Actor, employeeIds: string[]) =>
  tx.insert(activityLog).values(
    employeeIds.map((employeeId) => ({
      actorId: actor.userId,
      action: "user.invited",
      employeeId,
    }))
  )

type NewLogin = { employeeId: string; email: string }

/** New logins have no roles. */
async function createLogins(
  tx: Database,
  actor: Actor,
  today: string,
  logins: NewLogin[]
) {
  const employeeIds = logins.map(({ employeeId }) => employeeId)
  await tx.insert(users).values(logins)
  await logInvited(tx, actor, employeeIds)
  await emailInvitations(tx, today, employeeIds)
}

/** Which of these addresses already sign in, in small letters. */
export async function findLogins(
  db: Database,
  emails: string[]
): Promise<Set<string>> {
  if (emails.length === 0) return new Set()
  const rows = await db
    .select({ email: users.email })
    .from(users)
    .where(hasEmail(...emails))
  return new Set(rows.map(({ email }) => email.toLowerCase()))
}

/**
 * For people HR is adding now. An address that already signs in is left alone
 * and returned, because that login may have roles, and those are for admins.
 */
export async function giveNewEmployeesLogins(
  tx: Database,
  actor: Actor,
  today: string,
  people: NewLogin[]
): Promise<Set<string>> {
  requireHr(actor)
  const existing = await findLogins(
    tx,
    people.map(({ email }) => email)
  )
  const logins = people.filter(
    ({ email }) => !existing.has(email.toLowerCase())
  )
  if (logins.length > 0) await createLogins(tx, actor, today, logins)
  return existing
}

const roleNames: Record<Role, string> = { hr: "HR", it: "IT", admin: "Admin" }

const userChange = z
  .strictObject({
    disabled: z.boolean(),
    roles: z.array(z.enum(roles)).max(roles.length),
  })
  .partial()

/**
 * The login with an ID from listUsers. Admins can't touch their own, so that
 * they can't give themselves HR's access, or lock everyone out.
 */
async function lockUser(tx: Database, actor: Actor, id: string) {
  const [user] = await tx
    .select()
    .from(users)
    .where(or(eq(users.employeeId, id), eq(users.id, id)))
    .for("update")
  if (!user) throw new Refusal("not_found")
  if (user.id === actor.userId) throw new Refusal("not_allowed")
  return user
}

const newEmail = z.strictObject({
  email: z.string().trim().pipe(z.email().max(254)),
})

/**
 * Moves a login to another address. It works again once its owner has set a
 * password with a code that is sent there, so a wrong address gives nobody
 * access, and whoever was signed in is out at once.
 */
export async function changeLoginEmail(
  { db, actor, today }: Context,
  id: string,
  input: unknown
): Promise<void> {
  requireAdmin(actor)
  const { email } = parseInput(newEmail, input)

  await explainRefusals(
    db.transaction(async (tx) => {
      const user = await lockUser(tx, actor, id)
      if (user.email.toLowerCase() === email.toLowerCase()) {
        throw new Refusal("nothing_changed", ["email"])
      }
      await tx
        .update(users)
        .set({ email, authUserId: null })
        .where(eq(users.id, user.id))
      if (user.employeeId) {
        await tx
          .update(employees)
          .set({ companyEmail: email, updatedAt: new Date() })
          .where(eq(employees.id, user.employeeId))
      }
      await tx.delete(signInTries).where(eq(signInTries.userId, user.id))
      await tx.insert(activityLog).values({
        actorId: actor.userId,
        action: "user.email_changed",
        employeeId: user.employeeId,
        details: { userId: user.id },
      })
      await emailNewAddress(tx, today, user.id)
      // An address that never signed in was probably a mistake.
      if (user.authUserId) await emailOldAddress(tx, user.id, user.email)
      const { name } = await nameOfUser(tx, user.id)
      await tell(tx, today, and(hasRole(tx, "admin"), ne(users.id, user.id)), {
        kind: "login_moved",
        by: actor.userId,
        text: `moved the login of ${name} to another email address`,
        path: `/users/${id}`,
        isApart: true,
      })
    })
  )
}

/** The ID is the one from listUsers. */
export async function changeUser(
  { db, actor, today }: Context,
  id: string,
  input: unknown
): Promise<void> {
  requireAdmin(actor)
  const change = parseInput(userChange, input)

  await db.transaction(async (tx) => {
    const user = await lockUser(tx, actor, id)

    const log = (action: string, details: Record<string, unknown> = {}) =>
      tx.insert(activityLog).values({
        actorId: actor.userId,
        action,
        employeeId: user.employeeId,
        details: { userId: user.id, ...details },
      })

    if (
      change.disabled !== undefined &&
      change.disabled !== (user.disabledAt !== null)
    ) {
      await tx
        .update(users)
        .set({ disabledAt: change.disabled ? new Date() : null })
        .where(eq(users.id, user.id))
      await log(change.disabled ? "user.disabled" : "user.enabled")
      // Nobody is told about an address while the login is off.
      if (!change.disabled && !user.authUserId && user.employeeId) {
        await emailInvitations(tx, today, [user.employeeId])
      }
    }

    if (change.roles) {
      const wanted = [...new Set(change.roles)].sort()
      const existing = (
        await tx.select().from(userRoles).where(eq(userRoles.userId, user.id))
      )
        .map(({ role }) => role)
        .sort()
      if (wanted.join() === existing.join()) return

      await tx.delete(userRoles).where(eq(userRoles.userId, user.id))
      if (wanted.length > 0) {
        await tx
          .insert(userRoles)
          .values(wanted.map((role) => ({ userId: user.id, role })))
      }
      await log("user.roles_changed", { from: existing, to: wanted })
      const { name, code } = await nameOfUser(tx, user.id)
      const detail =
        wanted.map((role) => roleNames[role]).join(", ") || "No roles now"
      const by = actor.userId
      await tell(tx, today, eq(users.id, user.id), {
        kind: "roles_changed",
        by,
        text: "changed your roles",
        detail,
        path: code ? recordPath(code) : "/",
        isApart: true,
      })
      await tell(tx, today, and(hasRole(tx, "admin"), ne(users.id, user.id)), {
        kind: "roles_changed",
        by,
        text: `changed the roles of ${name}`,
        detail,
        path: `/users/${id}`,
        isApart: true,
      })
    }
  })
}
