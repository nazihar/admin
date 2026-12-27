import { PartlySaved } from "@/lib/memo-api"
import { Refused } from "@/lib/api"
import { formatDate, formatDay } from "@/lib/format"
import { refusalWords } from "@/lib/refusal-words"
import type { MemoEvent, MemoSummary } from "../../shared/memos"

export const pathToMemo = (id: string, ...parts: string[]) =>
  ["/memos", id, ...parts].join("/")

/** A draft opens where its initiator goes on with it. */
export const pathToOpen = ({ id, status }: MemoSummary) =>
  status === "draft" ? pathToMemo(id, "prepare") : pathToMemo(id)

/** Such as "NZ/MEMO/2026/0001, version 2". */
export const numberWithVersion = ({
  number,
  version,
}: Pick<MemoSummary, "number" | "version">) =>
  [number ?? "No number yet", version > 1 && `version ${version}`]
    .filter(Boolean)
    .join(", ")

/** Something that this person has to do, and nobody else. */
export const needsMe = ({
  isMyTurn,
  needsOther,
  isMine,
  status,
}: MemoSummary) => isMyTurn || needsOther || (isMine && status === "returned")

/** Why a memo is on the home page or under the bell. */
export function whyMemoWaits(memo: MemoSummary): string {
  if (memo.isMyTurn) return "Waiting for your signature"
  if (memo.needsOther) return "Choose someone else to sign"
  if (memo.isMine && memo.status === "returned") return "Returned to you"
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
    case "returned":
      return `Returned version ${version}`
    case "taken_back":
      return `Took version ${version} back`
    case "cancelled":
      return "Cancelled the memo"
    case "replaced":
      return `Asked ${to?.fullName} to sign instead of ${from?.fullName}`
    case "handed_over":
      return `Left, so the memo went to ${to?.fullName}`
  }
}

export const awayWords = (until: string) =>
  `On leave until ${formatDate(until)}`

/** For a list: when something last happened. */
export const memoDay = ({ at }: MemoSummary) => formatDay(at)

/** Why a memo wasn't saved, signed or changed. */
export function memoProblem(error: Error | null): string | null {
  if (!error) return null
  if (error instanceof PartlySaved) {
    return `The memo is saved, but not all its files. ${memoProblem(error.cause)}`
  }
  if (error instanceof Refused) {
    if (error.code === "already_decided") {
      return "Not saved. This memo changed meanwhile. Reload the page."
    }
    if (error.code === "wrong_password") return "This password isn't right."
    if (error.code === "too_many_tries") {
      return "Too many wrong tries. Wait 15 minutes, then try again."
    }
  }
  return refusalWords(error)
}
