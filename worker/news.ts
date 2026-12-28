import {
  and,
  count,
  desc,
  eq,
  inArray,
  isNull,
  lt,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { z } from "zod"

import { employees, news, users } from "../db/schema"
import {
  daysOfNews,
  newsInTray,
  type NewsKind,
  type NewsList,
  type NewsStatus,
} from "../shared/notifications"
import type { Actor } from "./actor"
import { currentStatuses } from "./current"
import type { Database } from "./database"
import { parseInput } from "./input"
import { userName } from "./user-name"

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
}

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
  { kind, by, text, detail = null, path, status, isApart }: NewsToTell
): Promise<void> {
  const people = await findUsers(
    db,
    today,
    and(who, by ? ne(users.id, by) : undefined)
  )
  if (people.length === 0) return
  if (!isApart) {
    // Several in a row that nobody read, such as comments, are one.
    await db.delete(news).where(
      and(
        eq(news.path, path),
        eq(news.kind, kind),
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

/** News that asks for something, until someone did it. */
const asking: NewsKind[] = [
  "request_sent",
  "request_second",
  "request_unanswered",
  "change_suggested",
  "document_sent",
  "office_sent",
  "office_approved",
  "office_moved",
  "task_urgent",
  "task_given",
  "task_to_check",
  "task_sent_back",
  "task_handed_over",
  "memo_turn",
]

/** Nobody has to do anymore what this news asked for. */
export async function settle(db: Database, ...paths: string[]): Promise<void> {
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
        inArray(news.kind, asking),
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
      and ${inArray(news.kind, asking)}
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
  await db
    .update(news)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(news.userId, actor.userId),
        isNull(news.readAt),
        "path" in read ? eq(news.path, read.path) : undefined
      )
    )
}

export async function forgetOldNews(db: Database, now = new Date()) {
  const oldest = new Date(now.getTime() - daysOfNews * 24 * 60 * 60 * 1000)
  await db.delete(news).where(lt(news.at, oldest))
}
