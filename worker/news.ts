import {
  and,
  count,
  desc,
  eq,
  inArray,
  isNull,
  lt,
  ne,
  not,
  sql,
  type SQL,
} from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { z } from "zod"

import { emails, employees, news, users } from "../db/schema"
import {
  daysOfNews,
  newsInTray,
  newsKind,
  type NewsKind,
  type NewsList,
  type NewsStatus,
} from "../shared/notifications"
import type { Actor } from "./actor"
import type { Database } from "./database"
import { parseInput } from "./input"
import {
  findUsers,
  findWays,
  hasRealAddress,
  wantsEmail,
  wasJustEmailed,
  type Email,
} from "./save-email"
import { nameOfUser, userName } from "./user-name"

// The news under the bell: what someone did, for each person it concerns. It
// is saved together with what happened, so it is never about something that
// failed. What is late or waits belongs on the home page, not here.

export type NewsToTell = {
  kind: NewsKind
  /** The user who did it, who isn't told. Empty if it happened by itself. */
  by: string | null
  /** Follows the name, or stands alone without one. */
  text: string
  /** Such as the title of a task. It never goes into an email. */
  detail?: string | null
  path: string
  status?: NewsStatus
  /** Otherwise the latest of several that nobody read stands for all. */
  isApart?: boolean
  /** The latest stands only for those that say the same. */
  isPerText?: boolean
  /** Other words for the email. With null it is only under the bell. */
  email?: Partial<Pick<Email, "subject" | "text" | "button">> | null
  /** It can't wait for the morning email. */
  isNow?: boolean
}

/** The login of an employee, to say who did something. */
export async function userOf(
  db: Database,
  employeeId: string
): Promise<string | null> {
  const [user] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.employeeId, employeeId))
  return user?.id ?? null
}

export async function tell(
  db: Database,
  today: string,
  /** For a query on users. Nothing here means everyone. */
  who: SQL | undefined,
  what: NewsToTell
): Promise<void> {
  const { kind, by, text, detail = null, path, status } = what
  const people = await findUsers(
    db,
    today,
    and(who, by ? ne(users.id, by) : undefined)
  )
  if (people.length === 0) return
  await emailNews(
    db,
    people.map(({ id }) => id),
    what
  )
  if (!what.isApart) {
    // Several in a row that nobody read, such as comments, are one.
    await db.delete(news).where(
      and(
        eq(news.path, path),
        eq(news.kind, kind),
        what.isPerText ? eq(news.text, text) : undefined,
        isNull(news.readAt),
        inArray(
          news.userId,
          people.map(({ id }) => id)
        )
      )
    )
  }
  await db.insert(news).values(
    people.map(({ id: userId }) => ({
      userId,
      kind,
      byUserId: by,
      text,
      detail,
      path,
      status,
    }))
  )
}

/** The email of its own, for the kinds of news that have one. */
async function emailNews(
  db: Database,
  userIds: string[],
  { kind, by, text, path, email, isNow = false }: NewsToTell
) {
  if (email === null) return
  if (!isNow && (await findWays(db))(kind) !== "at_once") return
  const people = await db
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        inArray(users.id, userIds),
        hasRealAddress,
        wantsEmail(kind, path),
        not(wasJustEmailed(kind, path))
      )
    )
  if (people.length === 0) return
  const words = by ? `${(await nameOfUser(db, by)).name} ${text}` : text
  await db.insert(emails).values(
    people.map(({ id: userId }) => ({
      userId,
      kind: "news" as const,
      newsKind: kind,
      mustAct: isNow || newsKind(kind).isFixed === true,
      subject: words,
      text: `${words}.`,
      button: "See the details",
      path,
      ...email,
    }))
  )
}

/** News that asks for something, until someone did it. */
export const askingKinds: NewsKind[] = [
  "request_sent",
  "request_second",
  "request_unanswered",
  "change_suggested",
  "document_sent",
  "office_sent",
  "office_approved",
  "office_moved",
  "office_message",
  "task_urgent",
  "task_given",
  "task_to_check",
  "task_sent_back",
  "task_handed_over",
  "memo_turn",
]

/** Nobody has to do anymore what this news asked for. */
export async function settle(
  db: Database,
  paths: string[],
  kinds = askingKinds
): Promise<void> {
  if (paths.length === 0) return
  await db
    .update(news)
    .set({
      doneAt: new Date(),
      readAt: sql`coalesce(${news.readAt}, now())`,
      status: null,
    })
    .where(
      and(
        inArray(news.path, paths),
        inArray(news.kind, kinds),
        isNull(news.doneAt)
      )
    )
}

/** For a query on users, whether nothing asked them for this yet. */
export const wasNotAsked = (path: string) =>
  sql`not exists (
    select 1 from ${news}
    where ${news.userId} = ${users.id}
      and ${news.path} = ${path}
      and ${inArray(news.kind, askingKinds)}
  )`

/** For a query on users, whether the same event told them nothing yet. */
export const wasNotTold = (path: string) =>
  sql`not exists (
    select 1 from ${news}
    where ${news.userId} = ${users.id}
      and ${news.path} = ${path}
      and ${news.at} = now()
  )`

type Context = { db: Database; actor: Actor }

export async function listNews(
  { db, actor }: Context,
  isAll = false
): Promise<NewsList> {
  const isOwn = eq(news.userId, actor.userId)
  const byUser = alias(users, "by_user")
  const query = db
    .select({
      id: news.id,
      kind: news.kind,
      byUserId: news.byUserId,
      name: sql<string>`coalesce(${employees.fullName}, ${byUser.email})`,
      code: userName(employees).code,
      text: news.text,
      detail: news.detail,
      path: news.path,
      status: news.status,
      at: news.at,
      readAt: news.readAt,
    })
    .from(news)
    .leftJoin(byUser, eq(byUser.id, news.byUserId))
    .leftJoin(employees, eq(employees.id, byUser.employeeId))
    .where(isOwn)
    .orderBy(desc(news.id))
    .$dynamic()
  const rows = await (isAll ? query : query.limit(newsInTray))
  const [{ unread }] = await db
    .select({ unread: count() })
    .from(news)
    .where(and(isOwn, isNull(news.readAt)))
  return {
    unread,
    news: rows.map(({ byUserId, name, code, at, readAt, ...one }) => ({
      ...one,
      by: byUserId ? { name, code } : null,
      at: at.toISOString(),
      isNew: readAt === null,
    })),
  }
}

const readInput = z.union([
  z.strictObject({ path: z.string().min(1).max(500) }),
  z.strictObject({ all: z.literal(true) }),
])

/** People read only their own news. */
export async function readNews(
  { db, actor }: Context,
  input: unknown
): Promise<void> {
  const read = parseInput(readInput, input)
  await readPaths({ db, actor }, "path" in read ? [read.path] : null)
}

/** Also for whoever opens or answers something without the bell. */
export async function readPaths(
  { db, actor }: Context,
  /** With null it is everything. */
  paths: string[] | null
): Promise<void> {
  await db
    .update(news)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(news.userId, actor.userId),
        isNull(news.readAt),
        paths ? inArray(news.path, paths) : undefined
      )
    )
}

export async function forgetOldNews(db: Database, now = new Date()) {
  const oldest = new Date(now.getTime() - daysOfNews * 24 * 60 * 60 * 1000)
  await db.delete(news).where(lt(news.at, oldest))
}
