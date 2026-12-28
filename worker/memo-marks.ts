import { and, asc, eq, or, isNotNull, sql } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { z } from "zod"

import {
  employees,
  memoMarks,
  memoReplies,
  memoVersions,
  users,
} from "../db/schema"
import {
  longestMemoComment,
  mostMarks,
  mostPoints,
  mostRects,
  type MemoMark,
  type MemoMarkShape,
} from "../shared/memos"
import type { Database } from "./database"
import { parseInput } from "./input"
import { share } from "./memo-changes"
import { emailMemoComment, tellMemoReview } from "./memo-emails"
import { findMemo, type Context, type FoundMemo } from "./memos"
import { Refusal } from "./refusal"
import { userName } from "./user-name"

// The review of a memo: what people mark on its pages and write about it. A
// mark that isn't shared never leaves the server for anyone but its writer.
// A shared one stays for good once someone answered it, and nothing changes
// once a memo is approved.

const spotInput = z.strictObject({ x: share, y: share })
const shapeInput = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("highlight"),
    areas: z
      .array(spotInput.extend({ width: share, height: share }))
      .min(1)
      .max(mostRects),
  }),
  z.strictObject({ kind: z.literal("comment"), spot: spotInput }),
  z.strictObject({
    kind: z.literal("pen"),
    lines: z
      .array(z.array(spotInput).min(1))
      .min(1)
      .refine(
        (lines) =>
          lines.reduce((sum, line) => sum + line.length, 0) <= mostPoints
      ),
  }),
]) satisfies z.ZodType<MemoMarkShape>

const textInput = z.string().trim().min(1).max(longestMemoComment)

const markInput = z
  .strictObject({
    version: z.uuid(),
    page: z.number().int().positive().max(1000),
    shape: shapeInput,
    text: textInput.nullable(),
    isShared: z.boolean(),
  })
  .refine(({ shape, text }) => shape.kind !== "comment" || text !== null, {
    path: ["text"],
  })

/** Shared ones, and this person's own. In the order they were made. */
export async function listMarks(
  context: Context,
  memoId: string
): Promise<MemoMark[]> {
  const { db, actor } = context
  const found = await findMemo(context, memoId)
  if (!found.canReview) throw new Refusal("not_allowed")
  const resolver = alias(employees, "resolver")
  const resolverUser = alias(users, "resolver_user")
  const rows = await db
    .select({
      id: memoMarks.id,
      number: memoMarks.number,
      versionId: memoMarks.versionId,
      version: memoVersions.version,
      page: memoMarks.page,
      shape: memoMarks.shape,
      text: memoMarks.text,
      userId: memoMarks.userId,
      by: userName(employees),
      at: memoMarks.createdAt,
      sharedAt: memoMarks.sharedAt,
      resolvedAt: memoMarks.resolvedAt,
      resolvedBy: {
        name: sql<string>`coalesce(${resolver.fullName}, ${resolverUser.email})`,
        code: sql<string | null>`${resolver.code}`,
      },
    })
    .from(memoMarks)
    .innerJoin(memoVersions, eq(memoVersions.id, memoMarks.versionId))
    .innerJoin(users, eq(users.id, memoMarks.userId))
    .leftJoin(employees, eq(employees.id, users.employeeId))
    .leftJoin(resolverUser, eq(resolverUser.id, memoMarks.resolvedBy))
    .leftJoin(resolver, eq(resolver.id, resolverUser.employeeId))
    .where(
      and(
        eq(memoMarks.memoId, memoId),
        or(isNotNull(memoMarks.sharedAt), eq(memoMarks.userId, actor.userId))
      )
    )
    .orderBy(asc(memoMarks.createdAt))
  const replies = await db
    .select({
      id: memoReplies.id,
      markId: memoReplies.markId,
      by: userName(employees),
      at: memoReplies.at,
      text: memoReplies.text,
    })
    .from(memoReplies)
    .innerJoin(memoMarks, eq(memoMarks.id, memoReplies.markId))
    .innerJoin(users, eq(users.id, memoReplies.userId))
    .leftJoin(employees, eq(employees.id, users.employeeId))
    // Only shared marks have any.
    .where(eq(memoMarks.memoId, memoId))
    .orderBy(asc(memoReplies.id))
  return rows.map(({ versionId, userId, at, resolvedBy, ...row }) => {
    const { sharedAt, resolvedAt, ...mark } = row
    const answers = replies.filter(({ markId }) => markId === mark.id)
    return {
      ...mark,
      at: at.toISOString(),
      isMine: userId === actor.userId,
      isShared: sharedAt !== null,
      canChange:
        userId === actor.userId &&
        (sharedAt === null ||
          (isInOpenReview(found) &&
            !isSettled(found, context, {
              versionId,
              sharedAt,
              resolvedAt,
              replies: answers.length,
            }))),
      resolved: resolvedAt && {
        by: resolvedBy,
        at: resolvedAt.toISOString(),
      },
      replies: answers.map(({ markId: _markId, at, ...reply }) => ({
        ...reply,
        at: at.toISOString(),
      })),
    }
  })
}

const isInOpenReview = ({ isInitiator, isApprover, memo }: FoundMemo) =>
  (isInitiator || isApprover) &&
  ["waiting", "returned", "taken_back"].includes(memo.status)

/**
 * A shared mark that someone answered can't change anymore. Nor can one that
 * went back with the memo, because it can be the only reason for that.
 */
const isSettled = (
  { steps }: FoundMemo,
  { actor }: Context,
  mark: {
    versionId: string
    sharedAt: Date
    resolvedAt: Date | null
    replies: number
  }
) =>
  mark.replies > 0 ||
  mark.resolvedAt !== null ||
  steps.some(
    ({ versionId, employeeId, returnedAt }) =>
      versionId === mark.versionId &&
      employeeId === actor.employeeId &&
      returnedAt !== null &&
      returnedAt >= mark.sharedAt
  )

/** One change at a time, only for those in the review while it is open. */
const review = <T>(
  context: Context,
  memoId: string,
  work: (tx: Database, found: FoundMemo) => Promise<T>
): Promise<T> =>
  context.db.transaction(async (tx) => {
    const found = await findMemo({ ...context, db: tx }, memoId, {
      isLocked: true,
    })
    if (!isInOpenReview(found)) throw new Refusal("not_allowed")
    return work(tx, found)
  })

const nextMark = async (tx: Database, memoId: string) => {
  const [{ last }] = await tx
    .select({ last: sql<number>`coalesce(max(${memoMarks.number}), 0)` })
    .from(memoMarks)
    .where(eq(memoMarks.memoId, memoId))
  return last + 1
}

async function tellComment(
  tx: Database,
  { today, actor }: Context,
  memo: FoundMemo["memo"],
  versionId: string
) {
  await tellMemoReview(tx, today, memo, versionId, "comment", actor)
  await emailMemoComment(tx, today, memo, actor)
}

export const addMark = (
  context: Context,
  memoId: string,
  input: unknown
): Promise<string> =>
  review(context, memoId, async (tx, { versions, memo }) => {
    const { version, isShared, ...mark } = parseInput(markInput, input)
    const { userId } = context.actor
    const isPublished = versions.some(
      ({ id, publishedAt }) => id === version && publishedAt !== null
    )
    if (!isPublished) throw new Refusal("not_found")
    // For each person, so that nobody can use up the room of the others.
    const own = await tx.$count(
      memoMarks,
      and(eq(memoMarks.memoId, memoId), eq(memoMarks.userId, userId))
    )
    if (own >= mostMarks) throw new Refusal("not_allowed")
    const [{ id }] = await tx
      .insert(memoMarks)
      .values({
        ...mark,
        memoId,
        versionId: version,
        userId,
        ...(isShared && {
          sharedAt: new Date(),
          number: await nextMark(tx, memoId),
        }),
      })
      .returning({ id: memoMarks.id })
    if (isShared) {
      await tellComment(tx, context, memo, version)
    }
    return id
  })

/** Refuses what others keep to themselves as if it weren't there. */
async function findMark(
  tx: Database,
  { actor }: Context,
  memoId: string,
  markId: string
) {
  const [mark] = await tx
    .select()
    .from(memoMarks)
    .where(and(eq(memoMarks.id, markId), eq(memoMarks.memoId, memoId)))
  if (!mark || (!mark.sharedAt && mark.userId !== actor.userId)) {
    throw new Refusal("not_found")
  }
  return mark
}

export const shareMark = (
  context: Context,
  memoId: string,
  markId: string
): Promise<void> =>
  review(context, memoId, async (tx, { memo }) => {
    const mark = await findMark(tx, context, memoId, markId)
    if (mark.sharedAt) return
    await tx
      .update(memoMarks)
      .set({ sharedAt: new Date(), number: await nextMark(tx, memoId) })
      .where(eq(memoMarks.id, markId))
    await tellComment(tx, context, memo, mark.versionId)
  })

/** Refuses unless this person made it, and nobody has answered it. */
async function findOwnMark(
  tx: Database,
  context: Context,
  found: FoundMemo,
  markId: string
) {
  const mark = await findMark(tx, context, found.memo.id, markId)
  if (mark.userId !== context.actor.userId) throw new Refusal("not_allowed")
  const { sharedAt } = mark
  if (sharedAt) {
    const replies = await tx.$count(memoReplies, eq(memoReplies.markId, markId))
    if (isSettled(found, context, { ...mark, sharedAt, replies })) {
      throw new Refusal("already_decided")
    }
  }
  return mark
}

export const changeMarkText = (
  context: Context,
  memoId: string,
  markId: string,
  input: unknown
): Promise<void> =>
  review(context, memoId, async (tx, found) => {
    const { text } = parseInput(
      z.strictObject({ text: textInput.nullable() }),
      input
    )
    const { shape } = await findOwnMark(tx, context, found, markId)
    if (shape.kind === "comment" && text === null) {
      throw new Refusal("invalid", ["text"])
    }
    await tx.update(memoMarks).set({ text }).where(eq(memoMarks.id, markId))
  })

/** Others may have read it already. */
export const unshareMark = (
  context: Context,
  memoId: string,
  markId: string
): Promise<void> =>
  review(context, memoId, async (tx, found) => {
    await findOwnMark(tx, context, found, markId)
    await tx
      .update(memoMarks)
      .set({ sharedAt: null, number: null })
      .where(eq(memoMarks.id, markId))
  })

/** What nobody else sees can also be deleted after the review has ended. */
export async function deleteMark(
  context: Context,
  memoId: string,
  markId: string
): Promise<void> {
  await context.db.transaction(async (tx) => {
    const found = await findMemo({ ...context, db: tx }, memoId, {
      isLocked: true,
    })
    const { sharedAt } = await findOwnMark(tx, context, found, markId)
    if (sharedAt && !isInOpenReview(found)) throw new Refusal("not_allowed")
    await tx.delete(memoMarks).where(eq(memoMarks.id, markId))
  })
}

export const resolveMark = (
  context: Context,
  memoId: string,
  markId: string,
  input: unknown
): Promise<void> =>
  review(context, memoId, async (tx) => {
    const { isResolved } = parseInput(
      z.strictObject({ isResolved: z.boolean() }),
      input
    )
    const mark = await findMark(tx, context, memoId, markId)
    if (!mark.sharedAt) throw new Refusal("not_allowed")
    if ((mark.resolvedAt !== null) === isResolved) return
    await tx
      .update(memoMarks)
      .set(
        isResolved
          ? { resolvedAt: new Date(), resolvedBy: context.actor.userId }
          : { resolvedAt: null, resolvedBy: null }
      )
      .where(eq(memoMarks.id, markId))
  })

export const replyToMark = (
  context: Context,
  memoId: string,
  markId: string,
  input: unknown
): Promise<void> =>
  review(context, memoId, async (tx, { memo }) => {
    const { text } = parseInput(z.strictObject({ text: textInput }), input)
    const mark = await findMark(tx, context, memoId, markId)
    if (!mark.sharedAt) throw new Refusal("not_allowed")
    await tx
      .insert(memoReplies)
      .values({ markId, userId: context.actor.userId, text })
    const { today, actor } = context
    await tellMemoReview(tx, today, memo, mark.versionId, "reply", actor)
  })
