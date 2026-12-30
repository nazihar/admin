import { and, eq, isNull, ne, notLike, or, sql, type SQL } from "drizzle-orm"

import { emails, emailWays, news, officeSettings, users } from "../db/schema"
import { newsKind, type EmailWay, type NewsKind } from "../shared/notifications"
import { currentStatuses } from "./current"
import type { Database } from "./database"

// Emails are saved together with what they are about, so none is lost or sent
// for something that failed. worker/email-sender.ts sends them. They never
// hold more than a name and the kind of request, because an email can be read
// on a locked phone or forwarded. The details are behind the link.

export type Email = Pick<
  typeof emails.$inferInsert,
  | "kind"
  | "subject"
  | "text"
  | "button"
  | "path"
  | "newsKind"
  | "mustAct"
  | "topics"
>

/** Those who match, can sign in, and still work here. */
export function findUsers(db: Database, today: string, who: SQL | undefined) {
  const statuses = currentStatuses(db, today)
  return db
    .select({ id: users.id })
    .from(users)
    .leftJoin(statuses, eq(statuses.employeeId, users.employeeId))
    .where(
      and(
        who,
        isNull(users.disabledAt),
        or(isNull(statuses.status), ne(statuses.status, "left"))
      )
    )
}

/** Nobody reads the addresses of the made-up people. */
export const hasRealAddress = notLike(users.email, "%@example.com")

/** For everyone who matches, can sign in, and still works here. */
export async function saveFor(
  db: Database,
  today: string,
  who: SQL | undefined,
  email: Email
): Promise<void> {
  const people = await findUsers(db, today, and(who, hasRealAddress))
  if (people.length === 0) return
  await db
    .insert(emails)
    .values(people.map(({ id: userId }) => ({ userId, ...email })))
}

/** How each kind of news is emailed now, with what admins changed. */
export async function findWays(
  db: Database
): Promise<(kind: NewsKind) => EmailWay> {
  const changed = new Map(
    (await db.select().from(emailWays)).map(({ kind, way }) => [kind, way])
  )
  const [office] = await db
    .select({ emailsNotices: officeSettings.emailsNotices })
    .from(officeSettings)
  return (kind) => {
    const { isFixed, email } = newsKind(kind)
    if (isFixed) return email
    if (kind === "notice_important" && !office.emailsNotices) return "never"
    return changed.get(kind) ?? email
  }
}

const answers: NewsKind[] = [
  "request_answered",
  "change_answered",
  "office_answered",
]
const memoAnswers: NewsKind[] = [
  "memo_returned",
  "memo_approved",
  "memo_paper",
  "memo_complete",
]

/** For a query on users, whether they want an email of its own about this. */
export function wantsEmail(kind: NewsKind, path: string): SQL | undefined {
  // A message to IT asks for something, and one to the person answers them.
  const isAnswer =
    answers.includes(kind) ||
    (kind === "office_message" && path.startsWith("/requests/"))
  if (isAnswer) return eq(users.wantsAnswers, true)
  if (memoAnswers.includes(kind)) return eq(users.wantsMemos, true)
}

/** Several of these in a row are one email. */
const talk: NewsKind[] = [
  "office_message",
  "memo_comment",
  "memo_reply",
  "task_urgent",
  "task_news",
  "task_named",
]

/**
 * Who had an email about the same thing in the last day, and hasn't looked at
 * it since. Ask before the earlier news is replaced.
 */
export const wasJustEmailed = (kind: NewsKind, path: string) =>
  talk.includes(kind)
    ? sql`(exists (
        select 1 from ${emails}
        where ${emails.userId} = ${users.id}
          and ${emails.path} = ${path}
          and ${emails.createdAt} > now() - interval '1 day'
      ) and exists (
        select 1 from ${news}
        where ${news.userId} = ${users.id}
          and ${news.path} = ${path}
          and ${news.readAt} is null
      ))`
    : sql`false`
