import { Refused } from "@/lib/api"
import { formatDate, formatDay } from "@/lib/format"
import { refusalWords } from "@/lib/refusal-words"
import type {
  MemoDetails,
  MemoEvent,
  MemoStep,
  MemoSummary,
} from "../../shared/memos"

export const pathToMemo = (id: string, ...parts: string[]) =>
  ["/memos", id, ...parts].join("/")

/** What this person just did, which the memo then says above its pages. */
export type MemoDone =
  "published" | "signed" | "approved" | "returned" | "paper_added"
export const pathAfter = (id: string, done: MemoDone) =>
  `${pathToMemo(id)}?done=${done}`

/**
 * Says how it goes on after that. Empty once something else has happened, such
 * as when someone opens the same address later.
 */
export function doneWords(memo: MemoDetails, done: string | null) {
  if (!done || memo.events.at(-1)?.kind !== done) return null
  const latest = memo.versions.find(({ publishedAt }) => publishedAt)
  const next = latest?.steps.find(({ status }) => status === "waiting")
  const writer = memo.initiator.fullName
  if (done === "returned") {
    return `Returned. ${writer} got an email and prepares version ${(latest?.version ?? 0) + 1}.`
  }
  if (done === "paper_added") {
    return "Signed paper added. The memo is approved, and everyone in it got an email."
  }
  const start = {
    published: "Published",
    signed: "Signed",
    approved: "Approved",
  }[done as "published" | "signed" | "approved"]
  if (next) {
    const verb = latest?.kind === "sign" ? "signs" : "answers"
    return `${start}. ${next.person.fullName} got an email and ${verb} next.`
  }
  return memo.status === "paper"
    ? `${start}. ${writer} got an email, prints it and collects the signatures.`
    : `${start}. The memo is approved, and ${writer} got an email.`
}

/** A draft opens where its initiator goes on with it. */
export const pathToOpen = ({ id, status }: MemoSummary) =>
  status === "draft" ? pathToMemo(id, "prepare") : pathToMemo(id)

/** Someone's own memo that was published, so a new one can start with it. */
export const canUseAgain = ({
  isMine,
  status,
}: Pick<MemoSummary, "isMine" | "status">) => isMine && status !== "draft"

/** What people read and answer now. The next version comes only later. */
export const latestOf = ({ versions }: MemoDetails) =>
  versions.find(({ publishedAt }) => publishedAt !== null)

export const openWords = (count: number) =>
  count === 1 ? "1 comment is still open" : `${count} comments are still open`

/** Such as "NZ/MEMO/2026/0001, version 2". */
export const numberWithVersion = ({
  number,
  version,
}: Pick<MemoSummary, "number" | "version">) =>
  [number ?? "No number yet", version > 1 && `version ${version}`]
    .filter(Boolean)
    .join(", ")

/** It came back, or waits for the signed paper. */
export const isLeftToWriter = ({
  isMine,
  status,
}: Pick<MemoSummary, "isMine" | "status">) =>
  isMine && (status === "returned" || status === "paper")

/** Something that this person has to do, and nobody else. */
export const needsMe = ({
  isMyTurn,
  needsOther,
  isMine,
  status,
}: MemoSummary) => isMyTurn || needsOther || isLeftToWriter({ isMine, status })

/** Why a memo is on the home page. */
export function whyMemoWaits(memo: MemoSummary): string {
  if (memo.isMyTurn)
    return `Waiting for your ${memo.kind === "sign" ? "signature" : "approval"}`
  if (memo.needsOther) {
    return `Choose someone else to ${memo.kind === "sign" ? "sign" : "approve"}`
  }
  if (memo.isMine && memo.status === "returned") return "Returned to you"
  if (memo.isMine && memo.status === "paper") return "Waiting for signed paper"
  if (memo.status === "approved") {
    return memo.isMine ? "Approved" : "Sent to you"
  }
  return "New in the review"
}

export function describeMemoEvent({
  kind,
  version,
  from,
  to,
}: MemoEvent): string {
  switch (kind) {
    case "published":
      return `Published version ${version}`
    case "opened":
      return `Opened version ${version}`
    case "signed":
      return `Signed version ${version}`
    case "approved":
      return `Approved version ${version}`
    case "returned":
      return `Returned version ${version}`
    case "taken_back":
      return `Took version ${version} back`
    case "cancelled":
      return "Cancelled the memo"
    case "paper_added":
      return "Added the signed paper"
    case "paper_changed":
      return "Changed the signed paper"
    case "replaced":
      return `Asked ${to?.fullName} instead of ${from?.fullName}`
    case "handed_over":
      return `Left, so the memo went to ${to?.fullName}`
  }
}

export const awayWords = (until: string) =>
  `On leave until ${formatDate(until)}`

/** Beside someone's name. The memo itself says why each one signs. */
export const signerWords = ({
  position,
  designation,
}: Pick<MemoStep, "position" | "designation">) =>
  [position === 0 && "Writer", designation].filter(Boolean).join(" · ")

/** For a list: when something last happened. */
export const memoDay = ({ at }: MemoSummary) => formatDay(at)

/** Why a memo wasn't saved, signed or changed. */
export function memoProblem(error: Error | null): string | null {
  if (!error) return null
  if (error instanceof Refused) {
    if (error.code === "already_decided") {
      return "Not saved. This memo changed meanwhile. Reload the page."
    }
    if (error.code === "record_changed") {
      return "Not saved. Someone changed this template meanwhile. Open it again from the list."
    }
    if (error.code === "wrong_password") return "This password isn't right."
    if (error.code === "too_many_tries") {
      return "Too many wrong tries. Wait 15 minutes, then try again."
    }
    if (error.code === "busy") {
      return "The password couldn't be checked just now. Try again in a minute."
    }
  }
  return refusalWords(error)
}
