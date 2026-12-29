import { and, count, desc, eq, gte, isNull, lt, ne, or, sql } from "drizzle-orm"

import { emails, users } from "../db/schema"
import { appName } from "../shared/brand"
import { officeToday, startOfOfficeDay } from "../shared/today"
import type { Database } from "./database"
import { hasRole } from "./has-role"
import { tell } from "./news"
import { nameOfUser } from "./user-name"

export type EmailSettings = {
  key: string
  /** Such as "Nazihar Group <admin@hr.company.com>". */
  from: string
  /** Where the buttons lead, such as "https://hr.company.com". */
  site: string
  /** The free plan is shared with the test site, so each has its part. */
  most: number
}

const day = 24 * 60 * 60 * 1000
/** Cloudflare's free plan allows 50 calls to other services in one run. */
const mostAtOnce = 45
/** Older news is no longer useful, for example after emails were switched off. */
const daysToTry = 14
const daysToKeep = 30
/**
 * Everyone who is invited also needs a code to set a password, usually on the
 * same day. So this takes up to 80 emails, and the rest is for requests.
 */
const mostInvitations = 40
/** After this share of a day, only what someone has to act on is sent. */
const shareForAll = 7 / 9

const escape = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")

type Waiting = Pick<
  typeof emails.$inferSelect,
  "subject" | "text" | "button" | "path"
>

/** Mail programs understand only old and simple HTML. */
export function contentOf(
  { subject, text, button, path }: Waiting,
  site: string
) {
  const link = site.replace(/\/+$/, "") + path
  return {
    subject,
    text: `${text}\n\n${button}: ${link}\n`,
    html: `<!doctype html>
<html lang="en"><body style="margin:0;padding:24px;font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#171717">
${text
  .split("\n")
  .map(
    (line) => `<p style="max-width:480px;margin:0 0 12px">${escape(line)}</p>`
  )
  .join("\n")}
<p style="margin:8px 0 0"><a href="${escape(link)}" style="display:inline-block;padding:8px 14px;border-radius:8px;background:#171717;color:#ffffff;text-decoration:none">${escape(button)}</a></p>
</body></html>`,
  }
}

export async function countToday(
  db: Database,
  now: Date,
  /** Only these. */
  kind?: (typeof emails.$inferSelect)["kind"]
) {
  // The email service counts days in UTC.
  const midnight = new Date(Math.floor(now.getTime() / day) * day)
  const [{ sent }] = await db
    .select({ sent: count() })
    .from(emails)
    .where(
      and(
        gte(emails.sentAt, midnight),
        kind ? eq(emails.kind, kind) : undefined
      )
    )
  return sent
}

/**
 * Sends what is waiting inside the free limits, first what someone has to act
 * on and then the oldest. Two runs at the same time never take the same email.
 * What can't be sent now stays: until there is room, or for the next morning.
 */
export async function sendWaitingEmails(
  db: Database,
  { key, from, site, most }: EmailSettings,
  now = new Date()
): Promise<void> {
  const sent = await countToday(db, now)
  let left = Math.min(mostAtOnce, most - sent)
  let othersLeft = Math.floor(most * shareForAll) - sent
  let invitationsLeft =
    mostInvitations - (await countToday(db, now, "invitation"))

  while (left > 0) {
    const goesOn = await db.transaction(async (tx) => {
      const [email] = await tx
        .select({
          id: emails.id,
          kind: emails.kind,
          subject: emails.subject,
          text: emails.text,
          button: emails.button,
          path: emails.path,
          mustAct: emails.mustAct,
          userId: users.id,
          to: sql<string>`coalesce(${emails.toAddress}, ${users.email})`,
          isElsewhere: sql<boolean>`${emails.toAddress} is not null`,
        })
        .from(emails)
        .innerJoin(users, eq(users.id, emails.userId))
        .where(
          and(
            isNull(emails.sentAt),
            isNull(emails.failedAt),
            isNull(users.disabledAt),
            gte(emails.createdAt, new Date(now.getTime() - daysToTry * day)),
            or(
              ne(emails.kind, "morning"),
              // What it says about today is wrong tomorrow.
              gte(emails.createdAt, startOfOfficeDay(now))
            ),
            othersLeft > 0 ? undefined : eq(emails.mustAct, true),
            invitationsLeft > 0 ? undefined : ne(emails.kind, "invitation")
          )
        )
        .orderBy(desc(emails.mustAct), emails.createdAt)
        .limit(1)
        .for("update", { of: emails, skipLocked: true })
      if (!email) return false

      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          // If saving fails after this, the next try isn't sent twice.
          "Idempotency-Key": email.id,
        },
        body: JSON.stringify({ from, to: email.to, ...contentOf(email, site) }),
      })
      // It will never accept this one, for example because of the address.
      const isRejected = response.status === 400 || response.status === 422
      if (!response.ok && !isRejected) {
        // The limit is reached, or the service or its key has a problem.
        console.error("Emails can't be sent now", { status: response.status })
        return false
      }

      await tx
        .update(emails)
        .set(isRejected ? { failedAt: now } : { sentAt: now })
        .where(eq(emails.id, email.id))
      if (isRejected && !email.isElsewhere)
        await tellRefused(tx, email.userId, now)
      if (email.kind === "invitation") invitationsLeft--
      return true
    })
    if (!goesOn) return
    left--
    othersLeft--
  }
}

/**
 * For someone who waits for it on the screen. It never stands in the database,
 * and the day's limit doesn't stop it.
 */
export async function emailDeviceCode(
  { key, from, site }: Pick<EmailSettings, "key" | "from" | "site">,
  to: string,
  code: string
): Promise<void> {
  const content = contentOf(
    {
      subject: `${code} is your sign-in code for ${appName}`,
      text: `Your code is ${code}. It works for 10 minutes.\nSomeone signed in with your password on a device that is new to ${appName}. If it wasn't you, they know your password, so choose a new one now.`,
      button: "Choose a new password",
      path: "/set-password",
    },
    site
  )
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from, to, ...content }),
  })
  if (!response.ok) {
    throw new Error(`Resend answered ${response.status} to a code`)
  }
}

/** Admins can correct the address. */
async function tellRefused(db: Database, userId: string, now: Date) {
  const { name } = await nameOfUser(db, userId)
  const [{ employeeId }] = await db
    .select({ employeeId: users.employeeId })
    .from(users)
    .where(eq(users.id, userId))
  await tell(db, officeToday(now), hasRole(db, "admin"), {
    kind: "address_refused",
    by: null,
    text: `Emails to ${name} don't arrive`,
    path: `/users/${employeeId ?? userId}`,
  })
}

export async function forgetOldEmails(db: Database, now = new Date()) {
  await db
    .delete(emails)
    .where(lt(emails.createdAt, new Date(now.getTime() - daysToKeep * day)))
}
