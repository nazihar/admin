import type { UserName } from "./users"
import type { AttendanceDay } from "./attendance"
import type { PersonLink } from "./employees"
import type { HalfDay } from "./leave-days"
import type { OfficeSummary } from "./office-requests"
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
  /** The names of the fields it changes, without their values. */
  fields: string[]
}
/** What the person's own manager answers first, and then HR. */
export type TeamRequest = AnyRequest & {
  /** Who has to answer now. Empty once it is decided. */
  waitingFor: "manager" | "hr" | null
  /** The last day for whoever has to answer now. */
  dueOn: string
}
export type LeaveSummary = TeamRequest & {
  kind: "leave"
  typeName: string
  startsOn: string
  endsOn: string
  halfDay: HalfDay | null
  days: number
  /** When a changed holiday last changed the days of approved leave. */
  daysChangedAt: string | null
}
/**
 * "times" says when someone was in the office. "home" and "visit" say that
 * they worked somewhere else, where nobody can punch.
 */
export type CorrectionKind = "times" | "home" | "visit"
/** Where someone worked instead of the office. */
export type WorkPlace = Exclude<CorrectionKind, "times">
export type CorrectionSummary = TeamRequest & {
  kind: "attendance_correction"
  correction: CorrectionKind
  /** The first day, and the only one for "times". */
  date: string
  endsOn: string
  /** Such as "09:00". Elsewhere, only for part of a single day. */
  startedAt: string | null
  /** Also empty if the day wasn't over yet. */
  endedAt: string | null
}
export type RequestSummary =
  ProfileChangeSummary | LeaveSummary | CorrectionSummary | OfficeSummary

export type RequestLists = {
  /** Whether older ones were left out of "mine" and of "decided". */
  hasOlder: { mine: boolean; decided: boolean }
  /** Whether anyone's requests can come to this person. */
  decides: boolean
  /** Waiting for this person's decision, oldest first. */
  toDecide: RequestSummary[]
  /** Requests this person can see, but someone else has to answer now. */
  waitingForOthers: RequestSummary[]
  /** Sent by this person, newest first. */
  mine: RequestSummary[]
  /** Other people's decided requests, newest first. */
  decided: RequestSummary[]
}

type Decision = {
  reason: string | null
  /** The decider's name, or their email if they are not an employee. */
  decidedBy: UserName | null
  isMine: boolean
  canDecide: boolean
  /** Such as when the only person in HR asks, and nobody else is an admin. */
  nobodyCanAnswer: boolean
}

type TeamDecision = Decision & {
  /** Written down by HR for the person, without a request. */
  isEntered: boolean
  managerApproval: { by: UserName; at: string } | null
  /** Whether HR still has to answer after this person approves. */
  goesToHr: boolean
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
  TeamDecision & {
    note: string | null
    /** What is left now. Empty for a type without a balance. */
    left: number | null
    canCancel: boolean
    /** Only for HR, when someone comes back before the last day. */
    canShorten: boolean
    /** Only for whoever decides: others in the team who are away then. */
    alsoAway?: PersonLink[]
  }
export type CorrectionDetails = CorrectionSummary &
  TeamDecision & {
    note: string
    /** What a single day is now. Empty for a day that hasn't come. */
    day: AttendanceDay | null
  }
export type RequestDetails =
  ProfileChangeDetails | LeaveDetails | CorrectionDetails
