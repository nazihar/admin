import type { PersonLink } from "./employees"
import type { SuggestedValue, SuggestSection } from "./suggestions"

export type RequestStatus = "pending" | "approved" | "refused" | "withdrawn"

export type RequestSummary = {
  id: string
  status: RequestStatus
  /** The person who sent it, and whose record it is about. */
  employee: PersonLink
  section: SuggestSection
  sentAt: string
  decidedAt: string | null
}

export type RequestLists = {
  /** Waiting for this person's decision, oldest first. */
  toDecide: RequestSummary[]
  /** Sent by this person, newest first. */
  mine: RequestSummary[]
  /** Other people's decided requests, newest first. */
  decided: RequestSummary[]
}

export type RequestDetails = RequestSummary & {
  changes: {
    field: string
    before: SuggestedValue
    after: SuggestedValue
    /** Only while it waits, and only if the record changed after sending. */
    now?: SuggestedValue
  }[]
  reason: string | null
  /** The decider's name, or their email if they are not an employee. */
  decidedBy: string | null
  isMine: boolean
  canDecide: boolean
}
