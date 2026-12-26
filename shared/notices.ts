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
  writtenBy: UserName
  changedAt: string | null
}

export type NoticeValues = Pick<
  NoticeDetails,
  "title" | "body" | "shownUntil"
> & {
  /** After a change: new again for everyone, also for those who read it. */
  tellAgain?: boolean
}
