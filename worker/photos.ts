import { eq, isNull, ne, or } from "drizzle-orm"
import type { Context as HonoContext } from "hono"
import { deleteCookie, getSignedCookie, setSignedCookie } from "hono/cookie"
import { z } from "zod"

import { employeePhotos, employees, users } from "../db/schema"
import { largestPhoto, type Photos } from "../shared/photos"
import type { Actor } from "./actor"
import { currentStatuses } from "./current"
import type { Database } from "./database"
import { log, openRecord, type Context } from "./editing"
import { parseInput } from "./input"
import { tellRecordChanged } from "./record-news"
import { Refusal } from "./refusal"
import { findUsers } from "./save-email"

// A list of people asks for many photos at once, and asking Neon who is signed
// in for each of them would be slow and could meet its limits. So whoever loads
// the list of photos gets a pass that opens photos for some hours.

const passHours = 12
const cookieName = "photos"
const cookieOptions = {
  prefix: "host",
  path: "/",
  secure: true,
  httpOnly: true,
  sameSite: "Strict",
} as const

/** Signed cookies need a key of their own, so it isn't the one for ID numbers. */
function signingKey(secret: string | undefined): string {
  if (!secret) throw new Error("ID_ENCRYPTION_KEY is missing")
  return `photos:${secret}`
}

export async function savePass(
  c: HonoContext,
  { userId }: Actor,
  secret: string | undefined
) {
  const seconds = passHours * 60 * 60
  const end = String(Date.now() + seconds * 1000)
  await setSignedCookie(c, cookieName, `${userId}.${end}`, signingKey(secret), {
    ...cookieOptions,
    maxAge: seconds,
  })
}

/**
 * Answers whose pass it is. Throws if there is none, it has ended, or someone
 * else made it.
 */
export async function checkPass(
  c: HonoContext,
  secret: string | undefined
): Promise<string> {
  const pass = await getSignedCookie(
    c,
    signingKey(secret),
    cookieName,
    cookieOptions.prefix
  )
  const [userId, end] = (pass || "").split(".")
  if (!end || Number(end) <= Date.now()) throw new Refusal("not_signed_in")
  return userId
}

export const forgetPass = (c: HonoContext) =>
  deleteCookie(c, cookieName, cookieOptions)

/** Everyone sees photos, but of people who have left only HR does. */
export async function listPhotos(
  db: Database,
  actor: Actor,
  today: string
): Promise<Photos> {
  const statuses = currentStatuses(db, today)
  const rows = await db
    .select({ code: employees.code, id: employeePhotos.id })
    .from(employeePhotos)
    .innerJoin(employees, eq(employees.id, employeePhotos.employeeId))
    .leftJoin(statuses, eq(statuses.employeeId, employees.id))
    .where(
      actor.roles.includes("hr")
        ? undefined
        : or(isNull(statuses.status), ne(statuses.status, "left"))
    )
  return Object.fromEntries(rows.map(({ code, id }) => [code, id]))
}

/** Only while they can still sign in. */
export async function readPhoto(
  db: Database,
  today: string,
  userId: string,
  id: string
): Promise<Uint8Array<ArrayBuffer>> {
  const isThem = eq(users.id, userId)
  if ((await findUsers(db, today, isThem)).length === 0) {
    throw new Refusal("not_signed_in")
  }
  const [row] = await db
    .select({ photo: employeePhotos.photo })
    .from(employeePhotos)
    .where(eq(employeePhotos.id, parseInput(z.uuid(), id)))
  if (!row) throw new Refusal("not_found")
  return Uint8Array.from(row.photo)
}

const isJpeg = (photo: Uint8Array) =>
  photo[0] === 0xff && photo[1] === 0xd8 && photo[2] === 0xff

/** Takes the place of the photo from before, or removes it. */
export async function savePhoto(
  context: Context,
  photo: Uint8Array | null
): Promise<void> {
  await context.db.transaction(async (tx) => {
    const employee = await openRecord(tx, context, ["photo"])
    if (photo && (photo.length > largestPhoto || !isJpeg(photo))) {
      throw new Refusal("invalid", ["photo"])
    }

    const removed = await tx
      .delete(employeePhotos)
      .where(eq(employeePhotos.employeeId, employee.id))
      .returning({ id: employeePhotos.id })
    if (photo) {
      await tx.insert(employeePhotos).values({ employeeId: employee.id, photo })
    } else if (removed.length === 0) {
      return
    }
    await log(tx, context.actor, employee.id, "employee.edited", {
      part: "photo",
    })
    await tellRecordChanged(tx, context, employee.id, "photo")
  })
}
