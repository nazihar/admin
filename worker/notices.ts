import { and, desc, eq, gte, ne, sql } from "drizzle-orm"
import { z } from "zod"

import {
  activityLog,
  employees,
  news,
  noticeReads,
  notices,
  users,
} from "../db/schema"
import type { NoticeDetails, NoticeSummary } from "../shared/notices"
import { requireHr, type Actor } from "./actor"
import { removeFilesOf } from "./attached-files"
import type { Database } from "./database"
import { parseInput } from "./input"
import { readPaths, tell } from "./news"
import { Refusal } from "./refusal"
import { userName } from "./user-name"

type Context = { db: Database; actor: Actor; today: string }

const newNotice = z.strictObject({
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1).max(5000),
  shownUntil: z.iso.date(),
  isImportant: z.boolean().optional(),
})
const noticeChange = newNotice
  .partial()
  .extend({ tellAgain: z.boolean().optional() })

const summary = ({ actor, today }: Context) => {
  const isShown = sql<boolean>`${notices.shownUntil} >= ${today}`
  return {
    id: notices.id,
    title: notices.title,
    writtenAt: notices.createdAt,
    shownUntil: notices.shownUntil,
    isShown,
    isNew: sql<boolean>`${isShown} and not exists (
      select 1 from ${noticeReads}
      where ${noticeReads.noticeId} = ${notices.id}
        and ${noticeReads.userId} = ${actor.userId}
    )`,
  }
}

const withTime = <T extends { writtenAt: Date }>(row: T) => ({
  ...row,
  writtenAt: row.writtenAt.toISOString(),
})

/** Everyone who can sign in may read every notice. The newest comes first. */
export async function listNotices(context: Context): Promise<NoticeSummary[]> {
  const rows = await context.db
    .select(summary(context))
    .from(notices)
    .orderBy(desc(notices.createdAt))
  return rows.map(withTime)
}

/** Those for the home page and the bell. */
export async function shownNotices(context: Context): Promise<NoticeSummary[]> {
  const rows = await context.db
    .select(summary(context))
    .from(notices)
    .where(gte(notices.shownUntil, context.today))
    .orderBy(desc(notices.createdAt))
  return rows.map(withTime)
}

export async function getNotice(
  context: Context,
  id: string
): Promise<NoticeDetails> {
  const [row] = await context.db
    .select({
      ...summary(context),
      body: notices.body,
      isImportant: notices.isImportant,
      changedAt: notices.changedAt,
      writtenBy: userName(employees),
    })
    .from(notices)
    .innerJoin(users, eq(users.id, notices.writtenBy))
    .leftJoin(employees, eq(employees.id, users.employeeId))
    .where(eq(notices.id, id))
  if (!row) throw new Refusal("not_found")
  return { ...withTime(row), changedAt: row.changedAt?.toISOString() ?? null }
}

/** From now on it is no longer new for this person. */
export async function readNotice(
  { db, actor }: Context,
  id: string
): Promise<void> {
  await readPaths({ db, actor }, [noticePath(id)])
  // Nothing happens if someone removed it in the meantime.
  await db
    .insert(noticeReads)
    .select(
      db
        .select({
          noticeId: notices.id,
          userId: sql<string>`${actor.userId}::uuid`.as("user_id"),
        })
        .from(notices)
        .where(eq(notices.id, id))
    )
    .onConflictDoNothing()
}

export async function addNotice(
  { db, actor, today }: Context,
  input: unknown
): Promise<string> {
  requireHr(actor)
  const values = parseInput(newNotice, input)
  if (values.shownUntil < today) throw new Refusal("invalid", ["shownUntil"])
  return db.transaction(async (tx) => {
    const [{ id }] = await tx
      .insert(notices)
      .values({ ...values, writtenBy: actor.userId })
      .returning({ id: notices.id })
    // Whoever wrote it knows what it says.
    await tx.insert(noticeReads).values({ noticeId: id, userId: actor.userId })
    await tellNotice({ db: tx, actor, today }, { ...values, id })
    await tx.insert(activityLog).values({
      actorId: actor.userId,
      action: "notice.added",
      details: { id, field: values.title },
    })
    return id
  })
}

const noticePath = (id: string) => `/notices/${id}`

const tellNotice = (
  { db, actor, today }: Context,
  notice: { id: string; title: string; isImportant?: boolean }
) =>
  tell(db, today, ne(users.id, actor.userId), {
    ...noticeWords(notice.isImportant),
    // It speaks for HR, whoever wrote it.
    by: null,
    detail: notice.title,
    path: noticePath(notice.id),
  })

const noticeWords = (isImportant = false) =>
  isImportant
    ? ({ kind: "notice_important", text: "Important notice from HR" } as const)
    : ({ kind: "notice_new", text: "New notice from HR" } as const)

export async function changeNotice(
  { db, actor, today }: Context,
  id: string,
  input: unknown
): Promise<void> {
  requireHr(actor)
  const { tellAgain, ...changes } = parseInput(noticeChange, input)
  await db.transaction(async (tx) => {
    const [notice] = await tx
      .select()
      .from(notices)
      .where(eq(notices.id, id))
      .for("update")
    if (!notice) throw new Refusal("not_found")
    const changed = (
      ["title", "body", "shownUntil", "isImportant"] as const
    ).filter(
      (field) =>
        changes[field] !== undefined && changes[field] !== notice[field]
    )
    if (changed.length === 0 && !tellAgain) return
    // A mistake in an old notice can be corrected without showing it again,
    // but nobody would see that an ended one is new.
    const lastDay = changes.shownUntil ?? notice.shownUntil
    if ((changed.includes("shownUntil") || tellAgain) && lastDay < today) {
      throw new Refusal("invalid", ["shownUntil"])
    }

    // A later last day doesn't change what the notice says.
    const wordsChanged = changed.includes("title") || changed.includes("body")
    if (changed.length > 0) {
      await tx
        .update(notices)
        .set({ ...changes, ...(wordsChanged && { changedAt: new Date() }) })
        .where(eq(notices.id, id))
    }
    const title = changes.title ?? notice.title
    const isImportant = changes.isImportant ?? notice.isImportant
    if (changed.includes("title") || changed.includes("isImportant")) {
      await tx
        .update(news)
        .set({
          detail: title,
          ...noticeWords(isImportant),
          // The next morning email has it for whoever didn't open it.
          ...(changed.includes("isImportant") && { summedAt: null }),
        })
        .where(eq(news.path, noticePath(id)))
    }
    if (tellAgain) {
      await tx.delete(news).where(eq(news.path, noticePath(id)))
      const again = { id, title, isImportant }
      await tellNotice({ db: tx, actor, today }, again)
      await tx
        .delete(noticeReads)
        .where(
          and(
            eq(noticeReads.noticeId, id),
            ne(noticeReads.userId, actor.userId)
          )
        )
    }
    await tx.insert(activityLog).values({
      actorId: actor.userId,
      action: "notice.changed",
      details: { id, field: title, changed },
    })
  })
}

export async function removeNotice(
  { db, actor }: Context,
  id: string
): Promise<void> {
  requireHr(actor)
  await db.transaction(async (tx) => {
    await removeFilesOf(tx, { place: "notice", id })
    const [notice] = await tx
      .delete(notices)
      .where(eq(notices.id, id))
      .returning({ title: notices.title })
    if (!notice) throw new Refusal("not_found")
    await tx.delete(news).where(eq(news.path, noticePath(id)))
    await tx.insert(activityLog).values({
      actorId: actor.userId,
      action: "notice.removed",
      details: { id, field: notice.title },
    })
  })
}
