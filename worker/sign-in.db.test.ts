import { and, desc, eq } from "drizzle-orm"
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest"

import { addSampleData } from "../db/sample-data"
import {
  activityLog,
  emails,
  employees,
  deviceCodes,
  knownDevices,
  news,
  signInTries,
  users,
} from "../db/schema"
import { freshDatabase } from "../db/test-database"
import { officeToday } from "../shared/today"
import { createApp } from "./app"
import type { AuthService, SignedIn } from "./auth-service"
import { Refusal } from "./refusal"
import { changeLoginEmail } from "./users"

const { db, close } = await freshDatabase()
afterAll(close)
beforeAll(async () => {
  await addSampleData(db)
  await db.update(users).set({ authUserId: null })
})

type Account = SignedIn & { password: string }
const accounts = new Map<string, Account>()
const sessions = new Map<string, SignedIn>()
const codes: string[] = []
let signedIn = 0
const goodCode = "246810"

/** Works like Neon's sign-in, as the trial on 25 December 2026 showed. */
const auth: AuthService = {
  createAccount: (email) => {
    if (!accounts.has(email)) addAccount(email, "nobody knows this")
    return Promise.resolve()
  },
  sendCode: (email) => {
    codes.push(email)
    return Promise.resolve()
  },
  setPassword: (email, code, password) => {
    const account = accounts.get(email)
    if (!account || code !== goodCode) return Promise.resolve(false)
    Object.assign(account, { password, emailVerified: true })
    return Promise.resolve(true)
  },
  signIn: (email, password) => {
    const account = accounts.get(email)
    if (account?.password !== password) return Promise.resolve(null)
    const token = `token/${++signedIn}+=`
    const person = { ...account, signedInAt: new Date() }
    sessions.set(token, person)
    return Promise.resolve({ token, person })
  },
  find: (token) => Promise.resolve(sessions.get(token) ?? null),
  signOut: (token) => {
    sessions.delete(token)
    return Promise.resolve()
  },
  signOutElsewhere: (token) => {
    const mine = sessions.get(token)?.id
    for (const [other, { id }] of sessions) {
      if (id === mine && other !== token) sessions.delete(other)
    }
    return Promise.resolve()
  },
}

function addAccount(email: string, password: string) {
  accounts.set(email, {
    id: `account-${email}`,
    email,
    emailVerified: false,
    password,
    signedInAt: new Date(),
  })
}

/** What admins on a new device got by email. */
const deviceEmails: { email: string; code: string }[] = []
let isEmailDown = false
const app = createApp({
  connectAuth: () => auth,
  emailCode: (_, email, code) => {
    if (isEmailDown) return Promise.reject(new Error("down"))
    deviceEmails.push({ email, code })
    return Promise.resolve()
  },
  openDatabase: () => Promise.resolve({ db, close: () => Promise.resolve() }),
})

async function send(
  path: string,
  body?: unknown,
  cookie = "",
  env: object = {}
) {
  const response = await app.request(
    `https://admin.example/api${path}`,
    {
      method: body === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    { APP_ENV: "test", ...env }
  )
  const setCookie = response.headers.get("Set-Cookie") ?? ""
  const text = await response.text()
  return {
    status: response.status,
    error: (text ? (JSON.parse(text) as { error?: string }) : {}).error,
    setCookie,
    cookie: setCookie.split(";")[0],
    device: /__Host-device=[0-9a-f]+/.exec(setCookie)?.[0] ?? "",
  }
}

const emailOf = (person: number) => `person${person}@example.com`
const password = "a long made-up password"
const setPassword = (person: number, changes: object = {}) =>
  send("/sign-in/password", {
    email: emailOf(person),
    code: goodCode,
    password,
    ...changes,
  })
const signIn = (person: number, changes: object = {}, device = "") =>
  send("/sign-in", { email: emailOf(person), password, ...changes }, device)
const userOf = async (person: number) => {
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, emailOf(person)))
  return user
}

const employee = 2
const admin = 6

beforeEach(async () => {
  await db.delete(signInTries)
  await db.delete(deviceCodes)
  await db.delete(emails)
  codes.length = 0
  deviceEmails.length = 0
})

it("lets an invited person set a password, sign in and sign out", async () => {
  expect((await signIn(employee)).error).toBe("wrong_password")

  const asked = await send("/sign-in/code", { email: " Person2@Example.com " })
  // It counts towards the free limit of the email service.
  expect(await db.$count(emails, eq(emails.kind, "sign_in_code"))).toBe(1)
  expect(asked.status).toBe(204)
  expect(codes).toEqual([emailOf(employee)])
  expect((await userOf(employee)).authUserId).toBeNull()

  const set = await setPassword(employee)
  expect(set.status).toBe(204)
  for (const part of [
    "__Host-session=",
    "HttpOnly",
    "Secure",
    "SameSite=Lax",
  ]) {
    expect(set.setCookie).toContain(part)
  }
  expect((await send("/me", undefined, set.cookie)).status).toBe(200)
  expect((await userOf(employee)).authUserId).toBe(
    "account-person2@example.com"
  )
  const [log] = await db
    .select()
    .from(activityLog)
    .orderBy(desc(activityLog.id))
    .limit(1)
  expect(log.action).toBe("user.password_set")

  const { cookie } = await signIn(employee)
  expect((await send("/me", undefined, cookie)).status).toBe(200)
  expect((await send("/sign-out", {}, cookie)).setCookie).toContain("Max-Age=0")
  expect((await send("/me", undefined, cookie)).error).toBe("not_signed_in")
})

it("refuses a made-up session", async () => {
  const refused = await send("/me", undefined, "__Host-session=made-up")
  expect(refused.error).toBe("not_signed_in")
})

it("gives strangers the same answers and never emails them", async () => {
  const email = "stranger@example.com"
  addAccount(email, password)
  expect((await send("/sign-in/code", { email })).status).toBe(204)
  expect(codes).toEqual([])
  expect((await send("/sign-in", { email, password })).error).toBe(
    "wrong_password"
  )
  const { error } = await setPassword(employee, { email })
  expect(error).toBe("wrong_code")

  // Even with a valid session from the sign-in service itself.
  const session = await auth.signIn(email, password)
  const cookie = `__Host-session=${encodeURIComponent(session!.token)}`
  expect((await send("/me", undefined, cookie)).error).toBe("not_signed_in")
})

it("shuts out someone who made an account with another person's email", async () => {
  const person = 3
  addAccount(emailOf(person), "the thief's password")
  const thief = await auth.signIn(emailOf(person), "the thief's password")
  const cookie = `__Host-session=${encodeURIComponent(thief!.token)}`
  const refused = await signIn(person, { password: "the thief's password" })
  expect(refused.error).toBe("wrong_password")

  await send("/sign-in/code", { email: emailOf(person) })
  expect((await setPassword(person)).status).toBe(204)
  expect((await send("/me", undefined, cookie)).error).toBe("not_signed_in")
})

it("asks admins for a longer password and a new sign-in after 24 hours", async () => {
  await send("/sign-in/code", { email: emailOf(admin) })
  const short = { password: "13 characters" }
  expect((await setPassword(admin, short)).error).toBe("invalid")
  const { cookie } = await setPassword(admin)
  expect((await send("/users", undefined, cookie)).status).toBe(200)

  const { cookie: colleague } = await signIn(employee)
  const signedIn = (hoursAgo: number) => {
    const then = new Date(Date.now() - hoursAgo * 60 * 60 * 1000)
    for (const session of sessions.values()) session.signedInAt = then
  }
  signedIn(23)
  expect((await send("/me", undefined, cookie)).status).toBe(200)
  signedIn(25)
  expect((await send("/me", undefined, cookie)).error).toBe("not_signed_in")
  expect((await send("/me", undefined, colleague)).status).toBe(200)
})

it("keeps employees signed in for 30 days, and HR for 7", async () => {
  const status = async (cookie: string, days: number) => {
    const then = new Date(Date.now() - days * 24 * 60 * 60 * 1000)
    for (const session of sessions.values()) session.signedInAt = then
    return (await send("/me", undefined, cookie)).status
  }
  const { cookie } = await signIn(employee)
  expect(await status(cookie, 29)).toBe(200)
  expect(await status(cookie, 31)).toBe(401)

  await send("/sign-in/code", { email: emailOf(1) })
  const { cookie: hr } = await setPassword(1)
  expect(await status(hr, 6)).toBe(200)
  expect(await status(hr, 8)).toBe(401)
})

it("moves a login to a new address, which needs its own code", async () => {
  const person = 4
  const email = "new-address@example.com"
  await send("/sign-in/code", { email: emailOf(person) })
  const { cookie } = await setPassword(person)
  const { id, employeeId } = await userOf(person)
  const actor = { userId: (await userOf(admin)).id, employeeId: null }
  const context = {
    db,
    today: officeToday(),
    actor: { ...actor, roles: ["admin" as const] },
  }
  const change = (address: string) =>
    changeLoginEmail(context, employeeId!, { email: address })
  await expect(change(emailOf(employee))).rejects.toMatchObject({
    code: "email_taken",
  })
  await expect(change(" Person4@example.com")).rejects.toMatchObject({
    code: "nothing_changed",
  })
  await change(email)
  const news = await db
    .select({ to: emails.toAddress, userId: emails.userId })
    .from(emails)
    .where(eq(emails.newsKind, "login_moved"))
  // Nobody reads the made-up addresses, so none of them gets an email.
  expect(news).toEqual([])

  expect((await send("/me", undefined, cookie)).error).toBe("not_signed_in")
  expect((await signIn(person)).error).toBe("wrong_password")
  expect((await signIn(person, { email })).error).toBe("wrong_password")
  await send("/sign-in/code", { email })
  expect(codes.at(-1)).toBe(email)
  const moved = await setPassword(person, { email })
  expect((await send("/me", undefined, moved.cookie)).status).toBe(200)
  const [user] = await db.select().from(users).where(eq(users.id, id))
  expect(user).toMatchObject({ email, authUserId: `account-${email}` })
  const [record] = await db
    .select()
    .from(employees)
    .where(eq(employees.id, employeeId!))
  expect(record.companyEmail).toBe(email)
})

it("needs the emailed code", async () => {
  const wrong = await setPassword(employee, { code: "111111" })
  expect(wrong).toMatchObject({ status: 422, error: "wrong_code", cookie: "" })
  expect((await setPassword(employee, { password: "short" })).error).toBe(
    "invalid"
  )
})

it("stops guessing, and tells the admins once", async () => {
  const wrong = { password: "wrong" }
  for (let tries = 0; tries < 5; tries++) {
    expect((await signIn(employee, wrong)).error).toBe("wrong_password")
  }
  expect((await signIn(employee)).error).toBe("too_many_tries")
  expect((await signIn(employee)).status).toBe(429)
  const { id } = await userOf(employee)
  const logged = await db.$count(
    activityLog,
    eq(activityLog.action, "user.sign_in_blocked")
  )
  expect(logged).toBe(1)

  await db
    .update(signInTries)
    .set({ startedAt: new Date(Date.now() - 16 * 60 * 1000) })
    .where(and(eq(signInTries.userId, id), eq(signInTries.kind, "password")))
  expect((await signIn(employee)).status).toBe(204)
  expect(await db.$count(signInTries)).toBe(0)
})

it("emails the person about a new password, and about a pause", async () => {
  const { id, authUserId } = await userOf(employee)
  const them = eq(users.id, id)
  const old = { email: emailOf(employee), authUserId }
  const email = "someone@office.test"
  await db.update(users).set({ email, authUserId: null }).where(them)
  await db.delete(emails)
  await send("/sign-in/code", { email })
  await setPassword(employee, { email })
  for (let tries = 0; tries < 6; tries++) {
    await signIn(employee, { email, password: "wrong" })
  }
  await db.update(users).set(old).where(them)
  const saved = await db
    .select({ kind: emails.newsKind, mustAct: emails.mustAct })
    .from(emails)
    .where(and(eq(emails.userId, id), eq(emails.kind, "news")))
  expect(saved.map(({ kind }) => kind).sort()).toEqual([
    "login_paused",
    "password_set",
  ])
  expect(saved.every(({ mustAct }) => mustAct)).toBe(true)
})

it("sends only a few codes an hour", async () => {
  for (let sent = 0; sent < 5; sent++) {
    await send("/sign-in/code", { email: emailOf(employee) })
  }
  const { error } = await send("/sign-in/code", { email: emailOf(employee) })
  expect(error).toBe("too_many_tries")
  expect(codes).toHaveLength(5)
})

it("cuts off a disabled login at once, also from a new password", async () => {
  const { cookie } = await signIn(employee)
  await db
    .update(users)
    .set({ disabledAt: new Date() })
    .where(eq(users.email, emailOf(employee)))
  expect((await send("/me", undefined, cookie)).error).toBe("not_signed_in")
  expect((await signIn(employee)).error).toBe("wrong_password")
  await send("/sign-in/code", { email: emailOf(employee) })
  expect(codes).toEqual([])
  expect((await setPassword(employee)).error).toBe("wrong_code")
})

it("sends no code to someone who has left", async () => {
  const left = 7
  await send("/sign-in/code", { email: emailOf(left) })
  expect(codes).toEqual([])
})

const lastLog = async () => {
  const [log] = await db
    .select()
    .from(activityLog)
    .orderBy(desc(activityLog.id))
    .limit(1)
  return log
}
/** With a password and a device that knows them. */
async function ready(person: number) {
  await db
    .update(users)
    .set({ disabledAt: null })
    .where(eq(users.email, emailOf(person)))
  const { device } = await setPassword(person)
  await db.delete(emails)
  return device
}

it("accepts 8 characters from everyone who is not an admin", async () => {
  const eight = { password: "8 letter" }
  expect((await setPassword(employee, { password: "7 chars" })).error).toBe(
    "invalid"
  )
  await ready(employee)
  expect((await setPassword(employee, eight)).status).toBe(204)
  expect((await signIn(employee, eight)).status).toBe(204)
})

it("never asks others for a code on a new device, and logs it", async () => {
  const device = await ready(employee)
  const fresh = await signIn(employee)
  expect(fresh.status).toBe(204)
  expect(fresh.device).not.toBe(device)
  expect(await lastLog()).toMatchObject({
    action: "user.signed_in",
    details: { isNewDevice: true },
  })
  // The same browser keeps its key.
  expect((await signIn(employee, {}, device)).device).toBe(device)
  expect(await lastLog()).toMatchObject({ details: { isNewDevice: false } })
  expect(deviceEmails).toEqual([])
})

it("asks an admin for an emailed code on a new device only", async () => {
  const device = await ready(admin)
  expect((await signIn(admin, {}, device)).status).toBe(204)
  expect(deviceEmails).toEqual([])

  const open = sessions.size
  const asked = await signIn(admin)
  expect(asked).toMatchObject({ status: 401, error: "code_needed", cookie: "" })
  expect(sessions.size).toBe(open)
  expect(deviceEmails).toHaveLength(1)
  const [{ email, code }] = deviceEmails
  expect(email).toBe(emailOf(admin))
  expect(code).toMatch(/^\d{6}$/)

  const other = code === "000000" ? "000001" : "000000"
  expect((await signIn(admin, { code: other })).error).toBe("wrong_code")
  // The code is nothing without the password.
  expect((await signIn(admin, { code, password: "wrong" })).error).toBe(
    "wrong_password"
  )
  const done = await signIn(admin, { code })
  expect(done.status).toBe(204)
  expect((await signIn(admin, {}, done.device)).status).toBe(204)
  // Once, and never for another device.
  expect((await signIn(admin, { code })).error).toBe("wrong_code")
})

it("takes no code after 10 minutes, and stops guesses", async () => {
  await ready(admin)
  await signIn(admin)
  const [{ code }] = deviceEmails
  await db
    .update(deviceCodes)
    .set({ sentAt: new Date(Date.now() - 11 * 60 * 1000) })
  for (let tries = 0; tries < 5; tries++) {
    expect((await signIn(admin, { code })).error).toBe("wrong_code")
  }
  await signIn(admin, { isNewCode: true })
  const { error } = await signIn(admin, { code: deviceEmails[1].code })
  expect(error).toBe("too_many_tries")
})

it("needs a longer password from someone who became an admin", async () => {
  const short = "ten letters"
  const device = await ready(admin)
  accounts.get(emailOf(admin))!.password = short
  const open = sessions.size
  const refused = await signIn(admin, { password: short }, device)
  expect(refused).toMatchObject({ status: 422, error: "password_too_short" })
  expect(sessions.size).toBe(open)
})

it("forgets every device with a new password", async () => {
  const old = await ready(admin)
  const { device } = await setPassword(admin)
  expect(device).not.toBe(old)
  expect((await signIn(admin, {}, old)).error).toBe("code_needed")
  const { id } = await userOf(admin)
  expect(await db.$count(knownDevices, eq(knownDevices.userId, id))).toBe(1)
})

it("lets nobody else pause a login where the person is known", async () => {
  const device = await ready(employee)
  for (let tries = 0; tries < 7; tries++) {
    await signIn(employee, { password: "wrong" })
  }
  expect((await signIn(employee)).error).toBe("too_many_tries")
  expect((await signIn(employee, {}, "__Host-device=made-up")).error).toBe(
    "too_many_tries"
  )
  // A device of a colleague doesn't count either.
  const other = await ready(admin)
  expect((await signIn(employee, {}, other)).error).toBe("too_many_tries")
  expect((await signIn(employee, {}, device)).status).toBe(204)
  // But there, too, guessing ends.
  for (let tries = 0; tries < 5; tries++) {
    await signIn(employee, { password: "wrong" }, device)
  }
  expect((await signIn(employee, {}, device)).error).toBe("too_many_tries")
})

it("limits the codes of a day, for one person and for all", async () => {
  await ready(employee)
  const ask = (person: number, env = {}, device = "") =>
    send("/sign-in/code", { email: emailOf(person) }, device, env)
  const device = await ready(employee)
  for (let sent = 0; sent < 8; sent++) {
    await db.delete(signInTries)
    expect((await ask(employee)).status).toBe(204)
  }
  await db.delete(signInTries)
  expect((await ask(employee)).error).toBe("too_many_tries")
  expect((await ask(employee, {}, device)).status).toBe(204)
  expect((await ask(5, { CODES_A_DAY: "9" })).error).toBe("too_many_tries")
  expect((await ask(5, { CODES_A_DAY: "10" })).status).toBe(204)
})

it("stops a visitor with too many tries before anything else", async () => {
  const asked: string[] = []
  const SIGN_IN_LIMIT = {
    idFromName: (name: string) => asked.push(name),
    get: () => ({ take: () => Promise.resolve(false) }),
  }
  const response = await app.request(
    "https://admin.example/api/sign-in",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "CF-Connecting-IP": "192.0.2.1",
      },
      body: "{}",
    },
    { APP_ENV: "test", SIGN_IN_LIMIT }
  )
  expect(response.status).toBe(429)
  expect(asked).toEqual(["192.0.2.1"])
})

it("tells the old address and the other admins when a login moves", async () => {
  const person = 5
  await ready(person)
  const { id, employeeId } = await userOf(person)
  const them = eq(users.id, id)
  await db.update(users).set({ email: "before@office.test" }).where(them)
  // Someone else who is an admin.
  const { id: otherAdmin } = await userOf(admin)
  const actor = {
    userId: (await userOf(employee)).id,
    employeeId: null,
    roles: ["admin" as const],
  }
  const context = { db, today: officeToday(), actor }
  await changeLoginEmail(context, employeeId!, { email: "after@office.test" })
  const [old] = await db
    .select()
    .from(emails)
    .where(eq(emails.newsKind, "login_moved"))
  expect(old).toMatchObject({ userId: id, toAddress: "before@office.test" })
  expect(old.text).not.toContain("after@")
  const told = await db
    .select({ userId: news.userId })
    .from(news)
    .where(eq(news.kind, "login_moved"))
  expect(told.map(({ userId }) => userId)).toContain(otherAdmin)
  expect(told.map(({ userId }) => userId)).not.toContain(id)
})

it("keeps the emailed code when a phone forgot the page meanwhile", async () => {
  await ready(admin)
  await signIn(admin)
  expect((await signIn(admin)).error).toBe("code_needed")
  expect(deviceEmails).toHaveLength(1)
  expect((await signIn(admin, { code: deviceEmails[0].code })).status).toBe(204)

  await signIn(admin)
  await signIn(admin, { isNewCode: true })
  expect(deviceEmails).toHaveLength(3)
  const [, old, fresh] = deviceEmails
  if (old.code !== fresh.code) {
    expect((await signIn(admin, { code: old.code })).error).toBe("wrong_code")
  }
  expect((await signIn(admin, { code: fresh.code })).status).toBe(204)
})

it("says so when the code could not be emailed", async () => {
  await ready(admin)
  isEmailDown = true
  // Also the second time, when no code is on its way.
  expect((await signIn(admin)).error).toBe("code_not_sent")
  expect((await signIn(admin)).error).toBe("code_not_sent")
  isEmailDown = false
  expect((await signIn(admin)).error).toBe("code_needed")
})

it("counts no try that the sign-in service didn't answer", async () => {
  await ready(employee)
  const real = auth.signIn
  auth.signIn = () => Promise.reject(new Refusal("busy"))
  for (let tries = 0; tries < 8; tries++) {
    expect((await signIn(employee)).error).toBe("busy")
  }
  auth.signIn = real
  expect((await signIn(employee)).status).toBe(204)
})
