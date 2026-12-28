import type { UserName } from "./users"

export type NoticeSummary = {
  id: string
  title: string
  writtenAt: string
  /** The last day on the home page. */
  shownUntil: string
  /** Still on the home page. */
  isShown: boolean
  /** Still shown, and this person hasn't opened it yet. */
  isNew: boolean
}

export type NoticeDetails = NoticeSummary & {
  body: string
  /** Also in the morning email of whoever hasn't opened it. */
  isImportant: boolean
  writtenBy: UserName
  changedAt: string | null
}

export type NoticeValues = Pick<
  NoticeDetails,
  "title" | "body" | "shownUntil"
> & {
  isImportant?: boolean
  /** After a change: new again for everyone, also for those who read it. */
  tellAgain?: boolean
}
