import { and, eq, gt, sql } from "drizzle-orm"
import type { AnyPgColumn } from "drizzle-orm/pg-core"

import { emails, memoViews, users } from "../db/schema"
import type { Actor } from "./actor"
import type { Database } from "./database"
import { nameOfActor, saveFor, type Email } from "./emails"

// Emails about memos. They never say what a memo is about, not even its
// subject. Replies, copies and everything else only show under the bell.

export const memoPath = (id: string) => `/memos/${id}`

/** The same for a column, to find the emails about a memo. */
export const memoPathOf = (id: AnyPgColumn) => sql<string>`'/memos/' || ${id}`

const send = (
  db: Database,
  today: string,
  memoId: string,
  employeeId: string,
  email: Pick<Email, "subject" | "text"> & Partial<Email>
) =>
  saveFor(db, today, eq(users.employeeId, employeeId), {
    kind: "memo",
    button: "Open the memo",
    path: memoPath(memoId),
    ...email,
  })

/** For whoever signs next. */
export async function emailMemoTurn(
  db: Database,
  today: string,
  memo: { id: string; initiator: string },
  employeeId: string
): Promise<void> {
  await send(db, today, memo.id, employeeId, {
    subject: `A memo from ${memo.initiator} is waiting for your signature`,
    text: `${memo.initiator} asks you to read a memo, and to sign or return it.`,
  })
}

/** For the initiator. */
export async function emailMemoAnswer(
  db: Database,
  today: string,
  memo: { id: string; initiatorId: string },
  answer: "returned" | "approved",
  actor: Actor
): Promise<void> {
  const name = await nameOfActor(db, actor)
  await send(
    db,
    today,
    memo.id,
    memo.initiatorId,
    answer === "returned"
      ? {
          subject: `${name} returned your memo`,
          text: `${name} returned your memo. Open it to see why, and to prepare the next version.`,
        }
      : {
          subject: "Your memo is approved",
          text: `${name} signed your memo as the last one, so it is approved now.`,
        }
  )
}

export const stuckSubject = "Your memo needs someone else's signature"

/** For the initiator, when someone they asked can't sign anymore. */
export async function emailMemoStuck(
  db: Database,
  today: string,
  memo: { id: string; initiatorId: string },
  gone: string
): Promise<void> {
  await send(db, today, memo.id, memo.initiatorId, {
    subject: stuckSubject,
    text: `${gone} can't sign your memo anymore. Open it to choose someone else.`,
  })
}

/** For whoever a memo belongs to, after its initiator left. */
export async function emailMemoHandedOver(
  db: Database,
  today: string,
  memo: { id: string; initiatorId: string },
  from: string
): Promise<void> {
  await send(db, today, memo.id, memo.initiatorId, {
    subject: `A memo of ${from} is yours now`,
    text: `${from} left, so you decide what happens with this memo. Open it to see what it needs.`,
  })
}

/**
 * For the initiator, about marks that someone shared. Several are one email,
 * until the initiator opens the memo again or a day has passed.
 */
export async function emailMemoComment(
  db: Database,
  today: string,
  memo: { id: string; initiatorId: string },
  actor: Actor
): Promise<void> {
  if (actor.employeeId === memo.initiatorId) return
  const [told] = await db
    .select({ id: emails.id })
    .from(emails)
    .innerJoin(users, eq(users.id, emails.userId))
    .where(
      and(
        eq(users.employeeId, memo.initiatorId),
        eq(emails.kind, "memo_comment"),
        eq(emails.path, memoPath(memo.id)),
        gt(emails.createdAt, sql`now() - interval '1 day'`),
        gt(
          emails.createdAt,
          sql`coalesce((
            select ${memoViews.seenAt} from ${memoViews}
            where ${memoViews.memoId} = ${memo.id}
              and ${memoViews.userId} = ${users.id}
          ), '-infinity')`
        )
      )
    )
    .limit(1)
  if (told) return
  const name = await nameOfActor(db, actor)
  await send(db, today, memo.id, memo.initiatorId, {
    kind: "memo_comment",
    subject: `${name} commented on your memo`,
    text: `${name} marked something in your memo. Open it to see and answer it.`,
  })
}
