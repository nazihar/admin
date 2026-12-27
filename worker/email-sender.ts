import {
  and,
  count,
  eq,
  gte,
  inArray,
  isNull,
  lt,
  ne,
  or,
  sql,
} from "drizzle-orm"

import { emails, users } from "../db/schema"
import { freeLimits } from "../shared/limits"
import type { Database } from "./database"

export type EmailSettings = {
  key: string
  /** Such as "Nazihar Group <admin@hr.company.com>". */
  from: string
  /** Where the buttons lead, such as "https://hr.company.com". */
  site: string
}

const day = 24 * 60 * 60 * 1000
/** Cloudflare's free plan allows 50 calls to other services in one run. */
const mostAtOnce = 45
/** Older news is no longer useful, for example after emails were switched off. */
const daysToTry = 14
const daysToKeep = 30
/** What a task email says about today is wrong tomorrow. */
const daysToTryTasks = 1
/**
 * Everyone who is invited also needs a code to set a password, usually on the
 * same day. So this takes up to 80 emails, and the rest is for requests.
 */
const mostInvitations = 40
/** Codes can't wait until tomorrow, so the last ones are kept for them. */
const keptForCodes = 10
const mostADay = freeLimits.emails.most - keptForCodes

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
<p style="max-width:480px;margin:0 0 20px">${escape(text)}</p>
<p style="margin:0"><a href="${escape(link)}" style="display:inline-block;padding:8px 14px;border-radius:8px;background:#171717;color:#ffffff;text-decoration:none">${escape(button)}</a></p>
</body></html>`,
  }
}

async function countToday(db: Database, now: Date, onlyInvitations: boolean) {
  // The email service counts days in UTC.
  const midnight = new Date(Math.floor(now.getTime() / day) * day)
  const [{ sent }] = await db
    .select({ sent: count() })
    .from(emails)
    .where(
      and(
        gte(emails.sentAt, midnight),
        onlyInvitations ? eq(emails.kind, "invitation") : undefined
      )
    )
  return sent
}

/**
 * Sends what is waiting, oldest first, inside the free limits. Emails about
 * tasks come last, so they never hold up a login or an answer to leave. Two runs at the
 * same time never take the same email. What can't be sent now stays.
 */
export async function sendWaitingEmails(
  db: Database,
  { key, from, site }: EmailSettings,
  now = new Date()
): Promise<void> {
  let left = Math.min(mostAtOnce, mostADay - (await countToday(db, now, false)))
  let invitationsLeft = mostInvitations - (await countToday(db, now, true))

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
          to: users.email,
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
              ne(emails.kind, "task"),
              gte(
                emails.createdAt,
                new Date(now.getTime() - daysToTryTasks * day)
              )
            ),
            invitationsLeft > 0
              ? undefined
              : inArray(
                  emails.kind,
                  emails.kind.enumValues.filter((kind) => kind !== "invitation")
                )
          )
        )
        .orderBy(sql`${emails.kind} = 'task'`, emails.createdAt)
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
      if (email.kind === "invitation") invitationsLeft--
      return true
    })
    if (!goesOn) return
    left--
  }
}

export async function forgetOldEmails(db: Database, now = new Date()) {
  await db
    .delete(emails)
    .where(lt(emails.createdAt, new Date(now.getTime() - daysToKeep * day)))
}
