import type { PersonLink } from "./employees"
import type { HalfDay } from "./leave-days"
import type { SuggestedValue, SuggestSection } from "./suggestions"

export type RequestStatus =
  | "pending"
  | "approved"
  | "refused"
  | "withdrawn"
  /** Approved leave that was called off. */
  | "cancelled"

type AnyRequest = {
  id: string
  status: RequestStatus
  /** The person who sent it, and whose record it is about. */
  employee: PersonLink
  sentAt: string
  decidedAt: string | null
}

export type ProfileChangeSummary = AnyRequest & {
  kind: "profile_change"
  section: SuggestSection
}
export type LeaveSummary = AnyRequest & {
  kind: "leave"
  typeName: string
  startsOn: string
  endsOn: string
  halfDay: HalfDay | null
  days: number
  /** The last day to answer, by law. */
  dueOn: string
}
export type RequestSummary = ProfileChangeSummary | LeaveSummary

export type RequestLists = {
  /** Whether anyone's requests can come to this person. */
  decides: boolean
  /** Waiting for this person's decision, oldest first. */
  toDecide: RequestSummary[]
  /** Leave that waits for the person's own manager, so HR only looks on. */
  waitingForManager: RequestSummary[]
  /** Sent by this person, newest first. */
  mine: RequestSummary[]
  /** Other people's decided requests, newest first. */
  decided: RequestSummary[]
}

type Decision = {
  reason: string | null
  /** The decider's name, or their email if they are not an employee. */
  decidedBy: string | null
  isMine: boolean
  canDecide: boolean
}

export type ProfileChangeDetails = ProfileChangeSummary &
  Decision & {
    changes: {
      field: string
      before: SuggestedValue
      after: SuggestedValue
      /** Only while it waits, and only if the record changed after sending. */
      now?: SuggestedValue
    }[]
  }
export type LeaveDetails = LeaveSummary &
  Decision & {
    note: string | null
    /** What is left now. Empty for a type without a balance. */
    left: number | null
    canCancel: boolean
    /** Only for whoever decides: others in the team who are away then. */
    alsoAway?: PersonLink[]
  }
export type RequestDetails = ProfileChangeDetails | LeaveDetails
