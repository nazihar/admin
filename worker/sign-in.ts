import { and, eq, gt, gte, isNull, ne, sql } from "drizzle-orm"
import type { Context as HonoContext } from "hono"
import { deleteCookie, getCookie, setCookie } from "hono/cookie"
import { z } from "zod"

import {
  activityLog,
  deviceCodes,
  emails,
  employees,
  knownDevices,
  signInTries,
  userRoles,
  users,
} from "../db/schema"
import { fingerprintOf } from "../shared/file-encryption"
import { longestPassword, shortestPassword } from "../shared/passwords"
import type { Actor } from "./actor"
import type { AuthService, Identity } from "./auth-service"
import { currentStatuses } from "./current"
import type { Database } from "./database"
import { countToday } from "./email-sender"
import { countCodeEmail, emailLoginPaused, emailPasswordSet } from "./emails"
import { hasRole } from "./has-role"
import { parseInput } from "./input"
import { tell } from "./news"
import { Refusal } from "./refusal"
import { userName } from "./user-name"

/** What someone can use before they are signed in. */
export type SignInContext = {
  db: Database
  auth: AuthService
  today: string
  /** From the cookie of this browser, if someone signed in here before. */
  device: string | undefined
  /** How many codes the site emails in a day. */
  codesADay: number
  /** The code for an admin on a new device. */
  makeCode: () => string
  emailCode: (email: string, code: string) => Promise<void>
}
type Context = SignInContext

export type SignedInHere = {
  /** For the cookie of the session. */
  token: string
  /** For the cookie of the device. */
  device: string
}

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

const deviceCookie = "device"
const deviceDays = 180

export const readDevice = (c: HonoContext) =>
  getCookie(c, deviceCookie, cookieOptions.prefix)
export const saveDevice = (c: HonoContext, key: string) =>
  setCookie(c, deviceCookie, key, {
    ...cookieOptions,
    maxAge: deviceDays * 24 * hour,
  })

export function isTooOld(actor: Actor, { signedInAt }: Identity): boolean {
  const [role] = (["admin", "hr"] as const).filter((role) =>
    actor.roles.includes(role)
  )
  const limit = longestSession[role ?? "everyone"]
  return Date.now() - signedInAt.getTime() > limit * 1000
}

/**
 * Tries on a device where the person signed in before are counted apart, so
 * that nobody else can pause their login there. The same goes for signing.
 */
const limits = {
  password: { most: 5, minutes: 15, what: "passwords" },
  known_password: { most: 5, minutes: 15, what: "passwords" },
  signing: { most: 5, minutes: 15, what: "passwords" },
  code: { most: 10, minutes: 6 * 60, what: "codes" },
  known_code: { most: 10, minutes: 6 * 60, what: "codes" },
  device_code: { most: 5, minutes: 15, what: "codes" },
  // Nobody has to know about these.
  code_sent: { most: 5, minutes: 60, what: null },
  known_code_sent: { most: 5, minutes: 60, what: null },
  device_code_sent: { most: 5, minutes: 60, what: null },
}
type TryKind = keyof typeof limits
/** Emails with a code for one person in 24 hours. */
const mostCodesEach = 8

/** Counts the try before it is made, so that many at once can't slip past. */
async function countTry(
  { db, today }: Pick<Context, "db" | "today">,
  userId: string,
  kind: TryKind
) {
  const { most, minutes, what } = limits[kind]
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

  if (count === most + 1 && what) {
    await db.insert(activityLog).values({
      action: "user.sign_in_blocked",
      employeeId: sql`(select ${users.employeeId} from ${users} where ${users.id} = ${userId})`,
      details: { userId },
    })
    // The log has every pause, but one message a day is enough.
    if (await wasToldOfPause(db, userId)) throw new Refusal("too_many_tries")
    const [login] = await db
      .select({ ...userName(employees), employeeId: users.employeeId })
      .from(users)
      .leftJoin(employees, eq(employees.id, users.employeeId))
      .where(eq(users.id, userId))
    const pause = minutes >= 60 ? `${minutes / 60} hours` : `${minutes} minutes`
    await emailLoginPaused(
      db,
      today,
      userId,
      pause,
      kind === "password" || kind === "code"
    )
    await tell(db, today, and(hasRole(db, "admin"), ne(users.id, userId)), {
      kind: "login_paused",
      by: null,
      text: `Too many wrong ${what} for ${login.name}`,
      detail: `Trying again is paused for ${pause}`,
      email: null,
      path: `/users/${login.employeeId ?? userId}`,
    })
  }
  throw new Refusal("too_many_tries")
}

const wasToldOfPause = async (db: Database, userId: string) =>
  (await db.$count(
    emails,
    and(
      eq(emails.userId, userId),
      eq(emails.newsKind, "login_paused"),
      gt(emails.createdAt, sql`now() - interval '1 day'`)
    )
  )) > 0

const forgetTries = (db: Database, userId: string, kind: TryKind) =>
  db
    .delete(signInTries)
    .where(and(eq(signInTries.userId, userId), eq(signInTries.kind, kind)))

/** Asks the sign-in service. A try only counts if that gave an answer. */
async function askAuth<T>(
  db: Database,
  userId: string,
  kind: TryKind,
  question: () => Promise<T>
): Promise<T> {
  try {
    return await question()
  } catch (error) {
    await db
      .update(signInTries)
      .set({ count: sql`greatest(${signInTries.count} - 1, 0)` })
      .where(and(eq(signInTries.userId, userId), eq(signInTries.kind, kind)))
    throw error
  }
}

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

const hashOf = (text: string) =>
  fingerprintOf(new TextEncoder().encode(text).buffer)

const isAdmin = async (db: Database, userId: string) =>
  (await db.$count(
    userRoles,
    and(eq(userRoles.userId, userId), eq(userRoles.role, "admin"))
  )) > 0

/** Whether this person has signed in on this device before. */
const knowsDevice = async (
  { db, device }: Context,
  userId: string
): Promise<boolean> =>
  device !== undefined &&
  (await db.$count(
    knownDevices,
    and(
      eq(knownDevices.userId, userId),
      eq(knownDevices.keyHash, await hashOf(device)),
      gte(
        knownDevices.usedAt,
        sql`now() - make_interval(days => ${deviceDays})`
      )
    )
  )) > 0

const isDeviceKey = (key: string | undefined): key is string =>
  /^[0-9a-f]{64}$/.test(key ?? "")

/** Two people can share a device, so a key that is there stays. */
async function rememberDevice(
  db: Database,
  device: string | undefined,
  userId: string
): Promise<string> {
  const key = isDeviceKey(device)
    ? device
    : [...crypto.getRandomValues(new Uint8Array(32))]
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("")
  await db
    .insert(knownDevices)
    .values({ userId, keyHash: await hashOf(key) })
    .onConflictDoUpdate({
      target: [knownDevices.userId, knownDevices.keyHash],
      set: { usedAt: sql`now()` },
    })
  return key
}

const signInInput = z.strictObject({
  email: emailInput,
  password: passwordInput,
  /** Only for an admin on a new device, after they got it by email. */
  code: z.string().trim().min(1).max(20).optional(),
  /** When the last one didn't arrive. */
  isNewCode: z.boolean().optional(),
})

export async function signIn(
  context: Context,
  input: unknown
): Promise<SignedInHere> {
  const { db, auth } = context
  const { email, password, code, isNewCode } = parseInput(signInInput, input)
  const login = await findLogin(context, email)
  // The same answer for a stranger as for a wrong password.
  if (!login?.authUserId) throw new Refusal("wrong_password")

  const isKnown = await knowsDevice(context, login.id)
  const kind = isKnown ? "known_password" : "password"
  await countTry(context, login.id, kind)
  const signedIn = await askAuth(db, login.id, kind, () =>
    auth.signIn(login.email, password)
  )
  if (signedIn?.person.id !== login.authUserId) {
    throw new Refusal("wrong_password")
  }
  await forgetTries(db, login.id, kind)

  if (await isAdmin(db, login.id)) {
    try {
      // Such as someone who became an admin after they chose it.
      if (password.length < shortestPassword.admin) {
        throw new Refusal("password_too_short")
      }
      if (!isKnown) await proveDevice(context, login, code, isNewCode)
    } catch (error) {
      await auth.signOut(signedIn.token)
      throw error
    }
  }
  await db.insert(activityLog).values({
    actorId: login.id,
    action: "user.signed_in",
    details: { userId: login.id, isNewDevice: !isKnown },
  })
  return {
    token: signedIn.token,
    device: await rememberDevice(db, context.device, login.id),
  }
}

const codeMinutes = 10

export function makeCode(): string {
  const [number] = crypto.getRandomValues(new Uint32Array(1))
  return String(number % 1_000_000).padStart(6, "0")
}

/** Goes on only with the emailed code. Without one, it sends it. */
async function proveDevice(
  context: Context,
  { id: userId, email }: { id: string; email: string },
  code: string | undefined,
  isNewCode = false
): Promise<void> {
  const { db } = context
  if (code === undefined) {
    // A phone can forget the page while someone looks for the email. The code
    // that they found then still works.
    const isOnItsWay = await db.$count(
      deviceCodes,
      and(
        eq(deviceCodes.userId, userId),
        gt(
          deviceCodes.sentAt,
          sql`now() - make_interval(mins => ${codeMinutes / 2})`
        )
      )
    )
    if (isOnItsWay && !isNewCode) throw new Refusal("code_needed")
    await countTry(context, userId, "device_code_sent")
    const fresh = context.makeCode()
    try {
      await context.emailCode(email, fresh)
    } catch (error) {
      console.error("A code could not be emailed", {
        name: (error as Error).name,
      })
      throw new Refusal("code_not_sent")
    }
    const codeHash = await hashOf(`${userId}:${fresh}`)
    await db
      .insert(deviceCodes)
      .values({ userId, codeHash })
      .onConflictDoUpdate({
        target: deviceCodes.userId,
        set: { codeHash, sentAt: sql`now()` },
      })
    await countCodeEmail(db, userId)
    throw new Refusal("code_needed")
  }

  await countTry(context, userId, "device_code")
  // Each code works once.
  const used = await db
    .delete(deviceCodes)
    .where(
      and(
        eq(deviceCodes.userId, userId),
        eq(deviceCodes.codeHash, await hashOf(`${userId}:${code}`)),
        gt(
          deviceCodes.sentAt,
          sql`now() - make_interval(mins => ${codeMinutes})`
        )
      )
    )
    .returning({ userId: deviceCodes.userId })
  if (used.length === 0) throw new Refusal("wrong_code")
  await forgetTries(db, userId, "device_code")
}

/** For a first password and a forgotten one. Never says who has a login. */
export async function sendCode(
  context: Context,
  input: unknown
): Promise<void> {
  const { email } = parseInput(z.strictObject({ email: emailInput }), input)
  const login = await findLogin(context, email)
  if (!login) return

  const isKnown = await knowsDevice(context, login.id)
  await countTry(context, login.id, isKnown ? "known_code_sent" : "code_sent")
  // Neon sends these with the free emails that everything else needs too.
  const isCode = eq(emails.kind, "sign_in_code")
  const sentToThem = await context.db.$count(
    emails,
    and(
      isCode,
      eq(emails.userId, login.id),
      gt(emails.sentAt, sql`now() - interval '1 day'`)
    )
  )
  if (
    // Others can use these up, which must not stop the person themselves.
    (!isKnown && sentToThem >= mostCodesEach) ||
    (await countToday(context.db, new Date(), "sign_in_code")) >=
      context.codesADay
  ) {
    throw new Refusal("too_many_tries")
  }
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

/**
 * Sets the password with the emailed code, then signs the person in. The code
 * also proves the device, and every device from before has to do so again.
 */
export async function setPassword(
  context: Context,
  input: unknown
): Promise<SignedInHere> {
  const { db, auth } = context
  const { email, code, password } = parseInput(setPasswordInput, input)
  const login = await findLogin(context, email)
  if (!login) throw new Refusal("wrong_code")

  const isKnown = await knowsDevice(context, login.id)
  const kind = isKnown ? "known_code" : "code"
  await countTry(context, login.id, kind)
  if (
    password.length < shortestPassword.admin &&
    (await isAdmin(db, login.id))
  ) {
    throw new Refusal("invalid", ["password"])
  }
  const isSet = await askAuth(db, login.id, kind, () =>
    auth.setPassword(login.email, code, password)
  )
  if (!isSet) {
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

  const device = await db.transaction(async (tx) => {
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
    await tx.delete(deviceCodes).where(eq(deviceCodes.userId, login.id))
    await tx.delete(knownDevices).where(eq(knownDevices.userId, login.id))
    return rememberDevice(tx, context.device, login.id)
  })
  return { token: signedIn.token, device }
}

/**
 * Asks someone who is signed in for their password once more, such as before
 * they sign a memo. Tries of others at the sign-in never stop them here.
 */
export async function confirmPassword(
  { db, auth, today }: Pick<Context, "db" | "auth" | "today">,
  { userId }: Actor,
  password: string
): Promise<void> {
  const [login] = await db
    .select({ email: users.email, authUserId: users.authUserId })
    .from(users)
    .where(eq(users.id, userId))
  await countTry({ db, today }, userId, "signing")
  const signedIn = await askAuth(db, userId, "signing", () =>
    auth.signIn(login.email, parseInput(passwordInput, password))
  )
  // This was only a question, so it leaves no second session behind.
  if (signedIn) await auth.signOut(signedIn.token)
  if (!signedIn || signedIn.person.id !== login.authUserId) {
    throw new Refusal("wrong_password")
  }
  await forgetTries(db, userId, "signing")
}
