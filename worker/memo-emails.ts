import { and, eq, inArray, or, sql, type SQL } from "drizzle-orm"

import { memoCopies, memoSteps, users } from "../db/schema"
import type { MemoKind, MemoStatus } from "../shared/memos"
import type { Actor } from "./actor"
import type { Database } from "./database"
import { nameOfActor } from "./emails"
import { settle, tell, userOf, type NewsToTell } from "./news"

// News about memos. The emails never say what a memo is about, not even its
// subject. Replies, copies and everything else only show under the bell.

type Memo = { id: string; initiatorId: string; subject: string }

export const memoPath = (id: string) => `/memos/${id}`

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

/** For whoever signs or approves next. Nobody else has to anymore. */
export async function tellMemoTurn(
  db: Database,
  today: string,
  memo: Memo & { initiator: string },
  kind: MemoKind,
  employeeId: string
): Promise<void> {
  await settle(db, [memoPath(memo.id)])
  const verb = kind === "sign" ? "sign" : "approve"
  await tellAbout(db, today, memo, isEmployee(employeeId), {
    kind: "memo_turn",
    by: await userOf(db, memo.initiatorId),
    text: `asks you to ${verb} a memo`,
    status: "pending",
    email: {
      subject: `A memo from ${memo.initiator} is waiting for your ${kind === "sign" ? "signature" : "approval"}`,
      text: `${memo.initiator} asks you to read a memo, and to ${verb} or return it.`,
      button: "Open the memo",
    },
  })
}

/** For the initiator. */
export async function tellMemoAnswer(
  db: Database,
  today: string,
  memo: Memo,
  /** "signed" and "approved" are the last answer, so it is approved. */
  answer: "returned" | "signed" | "approved",
  actor: Actor
): Promise<void> {
  await settle(db, [memoPath(memo.id)])
  const name = await nameOfActor(db, actor)
  await tellAbout(db, today, memo, isEmployee(memo.initiatorId), {
    kind: answer === "returned" ? "memo_returned" : "memo_approved",
    by: actor.userId,
    text:
      answer === "returned"
        ? "returned your memo"
        : `${answer} your memo as the last one`,
    status: answer === "returned" ? answer : "approved",
    email: {
      button: "Open the memo",
      ...(answer === "returned"
        ? {
            subject: `${name} returned your memo`,
            text: `${name} returned your memo. Open it to see why, and to prepare the next version.`,
          }
        : {
            subject: "Your memo is approved",
            text: `${name} ${answer} your memo as the last one, so it is approved now.`,
          }),
    },
  })
}

/** For the initiator, who collects the signatures now. */
export async function tellMemoPaper(
  db: Database,
  today: string,
  memo: Memo,
  actor: Actor
): Promise<void> {
  await settle(db, [memoPath(memo.id)])
  const name = await nameOfActor(db, actor)
  await tellAbout(db, today, memo, isEmployee(memo.initiatorId), {
    kind: "memo_paper",
    by: actor.userId,
    text: "approved your memo, so it can be signed on paper now",
    email: {
      subject: "Your memo is ready to be signed on paper",
      text: `${name} approved your memo as the last one. Print it, let everyone sign, and then add the scan.`,
      button: "Open the memo",
    },
  })
}

/** For everyone who approved it, once the signed paper is there. */
export async function tellMemoComplete(
  db: Database,
  today: string,
  memo: Memo,
  versionId: string,
  actor: Actor
): Promise<void> {
  await settle(db, [memoPath(memo.id)])
  const approvers = db
    .select({ id: memoSteps.employeeId })
    .from(memoSteps)
    .where(eq(memoSteps.versionId, versionId))
  await tellAbout(db, today, memo, inArray(users.employeeId, approvers), {
    kind: "memo_complete",
    by: actor.userId,
    text: "added the signed paper of a memo",
    status: "approved",
    email: {
      subject: "A memo that you approved is complete",
      text: `${await nameOfActor(db, actor)} added the paper that everyone signed, so the memo is approved now.`,
      button: "Open the memo",
    },
  })
}

/** For the initiator, while others still have to sign or approve. */
export const tellMemoSigned = (
  db: Database,
  today: string,
  memo: Memo,
  kind: MemoKind,
  actor: Actor
) =>
  tellAbout(db, today, memo, isEmployee(memo.initiatorId), {
    kind: "memo_signed",
    by: actor.userId,
    text: kind === "sign" ? "signed your memo" : "approved your memo",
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
  memo: Memo & { status: MemoStatus },
  outcome: "taken_back" | "cancelled",
  actor: Actor,
  /** The one it waited for. Or, on paper, all who approved it. */
  employeeIds: string[]
): Promise<void> {
  await settle(db, [memoPath(memo.id)])
  if (employeeIds.length === 0) return
  const what =
    memo.status === "paper"
      ? "a memo that you approved"
      : "a memo that waited for you"
  await tellAbout(db, today, memo, inArray(users.employeeId, employeeIds), {
    kind: "memo_withdrawn",
    by: actor.userId,
    text: outcome === "cancelled" ? `cancelled ${what}` : `took back ${what}`,
    ...(outcome === "cancelled" && { status: outcome }),
  })
}

export const stuckText = (gone: string) =>
  `${gone} can't answer your memo anymore`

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
    email: { text: `${stuckText(gone)}. Open it to choose someone else.` },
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
