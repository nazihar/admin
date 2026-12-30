import { and, asc, desc, eq, inArray, sql } from "drizzle-orm"

import {
  employees,
  memoEvents,
  memos,
  memoSteps,
  memoVersions,
  news,
  users,
} from "../db/schema"
import { currentStatuses } from "./current"
import type { Database } from "./database"
import { findHeirs } from "./handover"
import {
  tellMemoHandedOver,
  tellMemoStuck,
  memoPath,
  stuckText,
} from "./memo-emails"

/**
 * Every morning: when someone who left has a memo that needs a decision, it
 * goes to their manager, or the next one above. One that others are still
 * signing goes on without them. And when the next one to sign can't anymore,
 * the initiator is told once to choose someone else.
 */
export async function handOverMemos(
  db: Database,
  today: string
): Promise<void> {
  await db.transaction(async (tx) => {
    const open = await tx
      .select()
      .from(memos)
      .where(
        inArray(memos.status, ["waiting", "paper", "returned", "taken_back"])
      )
      .for("update")
    if (open.length === 0) return

    const statuses = currentStatuses(tx, today)
    const people = await tx
      .select({
        id: employees.id,
        name: employees.fullName,
        userId: users.id,
        hasLeft: sql<boolean>`coalesce(${statuses.status} = 'left', false)`,
        isDisabled: sql<boolean>`${users.id} is null or ${users.disabledAt} is not null`,
      })
      .from(employees)
      .leftJoin(users, eq(users.employeeId, employees.id))
      .leftJoin(statuses, eq(statuses.employeeId, employees.id))
    const byId = new Map(people.map((person) => [person.id, person]))
    const heirOf = await findHeirs(tx, today)

    for (const memo of open) {
      const [version] = await tx
        .select()
        .from(memoVersions)
        .where(eq(memoVersions.memoId, memo.id))
        .orderBy(desc(memoVersions.version))
        .limit(1)
      const steps = await tx
        .select()
        .from(memoSteps)
        .where(eq(memoSteps.versionId, version.id))
        .orderBy(asc(memoSteps.position))
      const next =
        memo.status === "waiting"
          ? steps.find(({ signedAt }) => signedAt === null)
          : undefined
      const signer = next && byId.get(next.employeeId)
      const isStuck = !!signer && (signer.hasLeft || signer.isDisabled)
      if (memo.status === "waiting" && !isStuck) continue

      const initiator = byId.get(memo.initiatorId)!
      if (!initiator.hasLeft) {
        if (isStuck) await tellOnce(tx, today, memo, signer.name)
        continue
      }

      // Nothing changes anymore in a version that is published.
      const isPublished = memo.status === "waiting" || memo.status === "paper"
      // Nobody decides about a memo that they also sign. One that is signed on
      // paper is decided already.
      let heir = heirOf(memo.initiatorId)
      while (
        heir &&
        (byId.get(heir)?.isDisabled ||
          (memo.status === "waiting" &&
            steps.some(({ employeeId }) => employeeId === heir)))
      ) {
        heir = heirOf(heir)
      }
      if (!heir || !initiator.userId) continue

      if (!isPublished) {
        await tx
          .delete(memoSteps)
          .where(
            and(
              eq(memoSteps.versionId, version.id),
              eq(memoSteps.employeeId, heir)
            )
          )
        const [own, ...others] = steps.filter(
          ({ employeeId }) => employeeId !== heir
        )
        await tx
          .update(memoSteps)
          .set({ employeeId: heir })
          .where(eq(memoSteps.id, own.id))
        for (const [index, { id, position }] of others.entries()) {
          if (position === index + 1) continue
          await tx
            .update(memoSteps)
            .set({ position: index + 1 })
            .where(eq(memoSteps.id, id))
        }
      }
      await tx
        .update(memos)
        .set({ initiatorId: heir, changedAt: new Date() })
        .where(eq(memos.id, memo.id))
      const [published] = await tx
        .select({ id: memoVersions.id })
        .from(memoVersions)
        .where(
          and(
            eq(memoVersions.memoId, memo.id),
            sql`${memoVersions.publishedAt} is not null`
          )
        )
        .orderBy(desc(memoVersions.version))
        .limit(1)
      await tx.insert(memoEvents).values({
        memoId: memo.id,
        versionId: published.id,
        userId: initiator.userId,
        kind: "handed_over",
        fromId: memo.initiatorId,
        toId: heir,
      })
      await tellMemoHandedOver(
        tx,
        today,
        { ...memo, initiatorId: heir },
        initiator.name
      )
    }
  })
}

async function tellOnce(
  tx: Database,
  today: string,
  memo: typeof memos.$inferSelect,
  gone: string
) {
  const told = await tx.$count(
    news,
    and(
      eq(news.path, memoPath(memo.id)),
      eq(news.kind, "memo_moved"),
      eq(news.text, stuckText(gone))
    )
  )
  if (told === 0) await tellMemoStuck(tx, today, memo, gone)
}
