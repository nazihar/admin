import { and, eq, gt, inArray, or, sql, type SQL } from "drizzle-orm"
import type { AnyPgColumn } from "drizzle-orm/pg-core"

import { emails, memoCopies, memoSteps, memoViews, users } from "../db/schema"
import type { Actor } from "./actor"
import type { Database } from "./database"
import { nameOfActor, saveFor, type Email } from "./emails"
import { settle, tell, userOf, type NewsToTell } from "./news"

// News about memos. The emails never say what a memo is about, not even its
// subject. Replies, copies and everything else only show under the bell.

type Memo = { id: string; initiatorId: string; subject: string }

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

const tellAbout = (
  db: Database,
  today: string,
  memo: Memo,
  who: SQL | undefined,
  news: Omit<NewsToTell, "detail" | "path">
) =>
  tell(db, today, who, {
    ...news,
    detail: memo.subject,
    path: memoPath(memo.id),
  })

const isEmployee = (id: string) => eq(users.employeeId, id)

/** For whoever signs next. Nobody else has to anymore. */
export async function tellMemoTurn(
  db: Database,
  today: string,
  memo: Memo & { initiator: string },
  employeeId: string
): Promise<void> {
  await settle(db, memoPath(memo.id))
  await tellAbout(db, today, memo, isEmployee(employeeId), {
    kind: "memo_turn",
    by: await userOf(db, memo.initiatorId),
    text: "asks you to sign a memo",
    status: "pending",
  })
  await send(db, today, memo.id, employeeId, {
    subject: `A memo from ${memo.initiator} is waiting for your signature`,
    text: `${memo.initiator} asks you to read a memo, and to sign or return it.`,
  })
}

/** For the initiator. */
export async function tellMemoAnswer(
  db: Database,
  today: string,
  memo: Memo,
  answer: "returned" | "approved",
  actor: Actor
): Promise<void> {
  await settle(db, memoPath(memo.id))
  await tellAbout(db, today, memo, isEmployee(memo.initiatorId), {
    kind: answer === "returned" ? "memo_returned" : "memo_approved",
    by: actor.userId,
    text:
      answer === "returned"
        ? "returned your memo"
        : "signed your memo as the last one",
    status: answer,
  })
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

/** For the initiator, while others still have to sign. */
export const tellMemoSigned = (
  db: Database,
  today: string,
  memo: Memo,
  actor: Actor
) =>
  tellAbout(db, today, memo, isEmployee(memo.initiatorId), {
    kind: "memo_signed",
    by: actor.userId,
    text: "signed your memo",
  })

/** For people with a copy, who see a memo once it is approved. */
export const tellMemoCopied = async (
  db: Database,
  today: string,
  memo: Memo,
  /** Who had one before. */
  before: string[] = []
) =>
  tellAbout(
    db,
    today,
    memo,
    and(
      inArray(
        users.employeeId,
        db
          .select({ id: memoCopies.employeeId })
          .from(memoCopies)
          .where(eq(memoCopies.memoId, memo.id))
      ),
      ...before.map((id) => sql`${users.employeeId} <> ${id}`)
    ),
    {
      kind: "memo_copy",
      by: await userOf(db, memo.initiatorId),
      text: "shared an approved memo with you",
    }
  )

/** For whoever had to sign when the initiator called it off. */
export async function tellMemoWithdrawn(
  db: Database,
  today: string,
  memo: Memo,
  outcome: "taken_back" | "cancelled",
  actor: Actor,
  employeeId: string | undefined
): Promise<void> {
  await settle(db, memoPath(memo.id))
  if (!employeeId) return
  await tellAbout(db, today, memo, isEmployee(employeeId), {
    kind: "memo_withdrawn",
    by: actor.userId,
    text:
      outcome === "cancelled"
        ? "cancelled a memo that you had to sign"
        : "took back a memo that you had to sign",
    ...(outcome === "cancelled" && { status: outcome }),
  })
}

export const stuckText = (gone: string) =>
  `${gone} can't sign your memo anymore`

/** For the initiator, when someone they asked can't sign anymore. */
export async function tellMemoStuck(
  db: Database,
  today: string,
  memo: Memo,
  gone: string
): Promise<void> {
  await tellAbout(db, today, memo, isEmployee(memo.initiatorId), {
    kind: "memo_moved",
    by: null,
    text: stuckText(gone),
  })
  await send(db, today, memo.id, memo.initiatorId, {
    subject: "Your memo needs someone else's signature",
    text: `${stuckText(gone)}. Open it to choose someone else.`,
  })
}

/** For whoever a memo belongs to, after its initiator left. */
export async function tellMemoHandedOver(
  db: Database,
  today: string,
  memo: Memo,
  from: string
): Promise<void> {
  await tellAbout(db, today, memo, isEmployee(memo.initiatorId), {
    kind: "memo_moved",
    by: null,
    text: `A memo of ${from}, who left, is yours now`,
  })
  await send(db, today, memo.id, memo.initiatorId, {
    subject: `A memo of ${from} is yours now`,
    text: `${from} left, so you decide what happens with this memo. Open it to see what it needs.`,
  })
}

/** For everyone in the review, about a mark or an answer to one. */
export async function tellMemoReview(
  db: Database,
  today: string,
  memo: Memo,
  versionId: string,
  what: "comment" | "reply",
  actor: Actor
): Promise<void> {
  const isInitiator = isEmployee(memo.initiatorId)
  const by = actor.userId
  if (what === "comment") {
    await tellAbout(db, today, memo, isInitiator, {
      kind: "memo_comment",
      by,
      text: "commented on your memo",
    })
  }
  const isInReview = inArray(
    users.employeeId,
    db
      .select({ id: memoSteps.employeeId })
      .from(memoSteps)
      .where(eq(memoSteps.versionId, versionId))
  )
  await tellAbout(
    db,
    today,
    memo,
    what === "comment"
      ? and(isInReview, sql`not ${isInitiator}`)
      : or(isInReview, isInitiator),
    {
      kind: "memo_reply",
      by,
      text: what === "comment" ? "commented on a memo" : "answered a comment",
    }
  )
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
