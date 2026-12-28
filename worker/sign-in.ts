import { and, eq, isNull, ne, sql } from "drizzle-orm"
import type { Context as HonoContext } from "hono"
import { deleteCookie, getCookie, setCookie } from "hono/cookie"
import { z } from "zod"

import {
  activityLog,
  employees,
  signInTries,
  userRoles,
  users,
} from "../db/schema"
import { longestPassword, shortestPassword } from "../shared/passwords"
import type { Actor } from "./actor"
import type { AuthService, Identity } from "./auth-service"
import { currentStatuses } from "./current"
import type { Database } from "./database"
import { countCodeEmail, emailLoginPaused, emailPasswordSet } from "./emails"
import { hasRole } from "./has-role"
import { parseInput } from "./input"
import { tell } from "./news"
import { Refusal } from "./refusal"
import { userName } from "./user-name"

type Context = { db: Database; auth: AuthService; today: string }

const hour = 60 * 60
/**
 * How long a sign-in lasts, in seconds. It is shorter for HR and admins, who can
 * open more than their own record.
 */
const longestSession = {
  admin: 24 * hour,
  hr: 7 * 24 * hour,
  everyone: 30 * 24 * hour,
}

const cookieName = "session"
const cookieOptions = {
  prefix: "host",
  path: "/",
  secure: true,
  httpOnly: true,
  sameSite: "Lax",
} as const

export const readSession = (c: HonoContext) =>
  getCookie(c, cookieName, cookieOptions.prefix)
export const saveSession = (c: HonoContext, token: string) =>
  setCookie(c, cookieName, token, {
    ...cookieOptions,
    maxAge: longestSession.everyone,
  })
export const forgetSession = (c: HonoContext) =>
  deleteCookie(c, cookieName, cookieOptions)

export function isTooOld(actor: Actor, { signedInAt }: Identity): boolean {
  const [role] = (["admin", "hr"] as const).filter((role) =>
    actor.roles.includes(role)
  )
  const limit = longestSession[role ?? "everyone"]
  return Date.now() - signedInAt.getTime() > limit * 1000
}

const limits = {
  password: { most: 5, minutes: 15 },
  code: { most: 10, minutes: 6 * 60 },
  code_sent: { most: 5, minutes: 60 },
}
type TryKind = keyof typeof limits

/** Counts the try before it is made, so that many at once can't slip past. */
async function countTry(
  { db, today }: Pick<Context, "db" | "today">,
  userId: string,
  kind: TryKind
) {
  const { most, minutes } = limits[kind]
  const isOver = sql`${signInTries.startedAt} < now() - ${`${minutes} minutes`}::interval`
  const [{ count }] = await db
    .insert(signInTries)
    .values({ userId, kind, count: 1 })
    .onConflictDoUpdate({
      target: [signInTries.userId, signInTries.kind],
      set: {
        count: sql`case when ${isOver} then 1 else ${signInTries.count} + 1 end`,
        startedAt: sql`case when ${isOver} then now() else ${signInTries.startedAt} end`,
      },
    })
    .returning({ count: signInTries.count })
  if (count <= most) return

  if (count === most + 1 && kind !== "code_sent") {
    await db.insert(activityLog).values({
      action: "user.sign_in_blocked",
      employeeId: sql`(select ${users.employeeId} from ${users} where ${users.id} = ${userId})`,
      details: { userId },
    })
    const [login] = await db
      .select({ ...userName(employees), employeeId: users.employeeId })
      .from(users)
      .leftJoin(employees, eq(employees.id, users.employeeId))
      .where(eq(users.id, userId))
    const pause = minutes >= 60 ? `${minutes / 60} hours` : `${minutes} minutes`
    await emailLoginPaused(db, today, userId, pause)
    await tell(db, today, and(hasRole(db, "admin"), ne(users.id, userId)), {
      kind: "login_paused",
      by: null,
      text: `Too many wrong ${kind === "code" ? "codes" : "passwords"} for ${login.name}`,
      detail: `Trying again is paused for ${pause}`,
      email: null,
      path: `/users/${login.employeeId ?? userId}`,
    })
  }
  throw new Refusal("too_many_tries")
}

const forgetTries = (db: Database, userId: string, kind: TryKind) =>
  db
    .delete(signInTries)
    .where(and(eq(signInTries.userId, userId), eq(signInTries.kind, kind)))

/** Someone HR or an admin has given a login, and who still works here. */
async function findLogin({ db, today }: Context, email: string) {
  const statuses = currentStatuses(db, today)
  const [login] = await db
    .select({
      id: users.id,
      authUserId: users.authUserId,
      email: users.email,
      name: employees.fullName,
      status: statuses.status,
    })
    .from(users)
    .leftJoin(employees, eq(employees.id, users.employeeId))
    .leftJoin(statuses, eq(statuses.employeeId, users.employeeId))
    .where(
      and(
        eq(sql`lower(${users.email})`, email.toLowerCase()),
        isNull(users.disabledAt)
      )
    )
  return login && login.status !== "left" ? login : null
}

const emailInput = z.string().trim().pipe(z.email().max(254))
const passwordInput = z.string().min(1).max(longestPassword)

const signInInput = z.strictObject({
  email: emailInput,
  password: passwordInput,
})

/** Answers with the token for the cookie. */
export async function signIn(
  context: Context,
  input: unknown
): Promise<string> {
  const { email, password } = parseInput(signInInput, input)
  const login = await findLogin(context, email)
  // The same answer for a stranger as for a wrong password.
  if (!login?.authUserId) throw new Refusal("wrong_password")

  await countTry(context, login.id, "password")
  const signedIn = await context.auth.signIn(login.email, password)
  if (signedIn?.person.id !== login.authUserId) {
    throw new Refusal("wrong_password")
  }
  await forgetTries(context.db, login.id, "password")
  return signedIn.token
}

/** For a first password and a forgotten one. Never says who has a login. */
export async function sendCode(
  context: Context,
  input: unknown
): Promise<void> {
  const { email } = parseInput(z.strictObject({ email: emailInput }), input)
  const login = await findLogin(context, email)
  if (!login) return

  await countTry(context, login.id, "code_sent")
  if (!login.authUserId) {
    await context.auth.createAccount(login.email, login.name ?? login.email)
  }
  await context.auth.sendCode(login.email)
  await countCodeEmail(context.db, login.id)
}

const setPasswordInput = z.strictObject({
  email: emailInput,
  code: z.string().trim().min(1).max(20),
  password: passwordInput.min(shortestPassword.everyone),
})

/** Sets the password with the emailed code, then signs the person in. */
export async function setPassword(
  context: Context,
  input: unknown
): Promise<string> {
  const { db, auth } = context
  const { email, code, password } = parseInput(setPasswordInput, input)
  const login = await findLogin(context, email)
  if (!login) throw new Refusal("wrong_code")

  await countTry(context, login.id, "code")
  const isAdmin = await db.$count(
    userRoles,
    and(eq(userRoles.userId, login.id), eq(userRoles.role, "admin"))
  )
  if (isAdmin && password.length < shortestPassword.admin) {
    throw new Refusal("invalid", ["password"])
  }
  if (!(await auth.setPassword(login.email, code, password))) {
    throw new Refusal("wrong_code")
  }

  const signedIn = await auth.signIn(login.email, password)
  // Someone else could have made an account with this address before its owner.
  // Only the code proves who owns it, so nothing is linked without that proof.
  if (
    !signedIn?.person.emailVerified ||
    signedIn.person.email.toLowerCase() !== login.email.toLowerCase() ||
    (login.authUserId && login.authUserId !== signedIn.person.id)
  ) {
    throw new Refusal("wrong_code")
  }
  // Anyone who was signed in with the old password is out.
  await auth.signOutElsewhere(signedIn.token)

  await db.transaction(async (tx) => {
    // An admin may have moved the login to another address meanwhile.
    const linked = await tx
      .update(users)
      .set({ authUserId: signedIn.person.id })
      .where(and(eq(users.id, login.id), eq(users.email, login.email)))
      .returning({ id: users.id })
    if (linked.length === 0) throw new Refusal("wrong_code")
    await tx.delete(signInTries).where(eq(signInTries.userId, login.id))
    await tx.insert(activityLog).values({
      actorId: login.id,
      action: "user.password_set",
      details: { userId: login.id },
    })
    await emailPasswordSet(tx, context.today, login.id)
  })
  return signedIn.token
}

/**
 * Asks someone who is signed in for their password once more, such as before
 * they sign a memo. Wrong ones count together with those at the sign-in.
 */
export async function confirmPassword(
  { db, auth, today }: Context,
  { userId }: Actor,
  password: string
): Promise<void> {
  const [login] = await db
    .select({ email: users.email, authUserId: users.authUserId })
    .from(users)
    .where(eq(users.id, userId))
  await countTry({ db, today }, userId, "password")
  const signedIn = await auth.signIn(
    login.email,
    parseInput(passwordInput, password)
  )
  // This was only a question, so it leaves no second session behind.
  if (signedIn) await auth.signOut(signedIn.token)
  if (!signedIn || signedIn.person.id !== login.authUserId) {
    throw new Refusal("wrong_password")
  }
  await forgetTries(db, userId, "password")
}
