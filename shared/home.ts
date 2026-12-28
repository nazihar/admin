import type { DocumentKind } from "./documents"
import type { UserName } from "./users"
import type { EndingWarranty } from "./equipment"
import type { PersonLink } from "./employees"
import type { LimitName } from "./limits"
import type { NoticeSummary } from "./notices"
import type { OfficeSummary } from "./office-requests"
import type { Away } from "./leave-calendar"
import type { EmploymentStatus } from "./employment"

export type UpcomingDate = {
  date: string
  employee: PersonLink
} & (
  | { kind: "probation_ends" | "contract_ends" | "joins" | "job_change" }
  | { kind: "status_change"; status: EmploymentStatus }
)

export const recordDetails = [
  "emergencyContact",
  "dateOfBirth",
  "presentAddress",
  "nid",
  "consent",
] as const
export type RecordDetail = (typeof recordDetails)[number]

/** What people change on their own record at once, without HR's approval. */
export const ownParts = [
  "personalContact",
  "emergencyContacts",
  "photo",
] as const
export type OwnPart = (typeof ownParts)[number]

/** Asked for apart from the rest, because the bell needs only the rest. */
export type HomeAttendance = {
  /** Only on a day when this person should punch, and while the device works. */
  today: {
    firstAt: string | null
    /** No punch, and too late to come on time. */
    isNotIn: boolean
    /** A request for today waits for an answer. */
    isAsked: boolean
  } | null
  /** The last working day, without the punches it needs. Not asked for yet. */
  missing: {
    date: string
    /** The only punch, or empty if there was none. */
    at: string | null
  } | null
  /** Of a manager's team, or of everyone for HR. */
  team: {
    notIn: number
    late: number
    /** Without a punch, but nobody expects one yet. */
    expected: number
  } | null
  /** HR and admins only: when a device that worked before last called. */
  silentSince: string | null
}

export type Home = {
  /** What HR tells everyone, until its last day. Newest first. */
  notices: NoticeSummary[]
  /** Soonest first. An end date that has passed stays until HR acts on it. */
  upcoming: UpcomingDate[]
  /** People in the team who are on leave today. For HR, everyone. */
  awayToday: Away[]
  /** What is missing from this person's own record, if they can add it. */
  myMissing: RecordDetail[]
  /** HR only: records with something missing. */
  incomplete?: { employee: PersonLink; missing: RecordDetail[] }[]
  /** HR only: people who changed these parts of their own record lately. */
  ownChanges?: { employee: PersonLink; parts: OwnPart[]; changedAt: string }[]
  /** HR only: people who sent documents that wait. The oldest first. */
  waitingDocuments?: { employee: PersonLink; id: string; kind: DocumentKind }[]
  /** For whoever looks after equipment: the soonest first. */
  endingWarranties?: EndingWarranty[]
  /** For whoever answers office requests: what they have to do. */
  officeWork?: OfficeSummary[]
  /** Admins only: exports to Excel by other people lately. */
  exports?: { id: number; person: UserName; exportedAt: string }[]
  /** Admins only: other people who showed many ID numbers within an hour. */
  manyReveals?: { person: UserName; count: number; at: string }[]
  /** Admins only: a nightly backup was missed. Empty if there never was one. */
  missedBackup?: { lastAt: string | null }
  /** Admins only: free limits that are at least 70% used. */
  nearLimits?: { name: LimitName; share: number }[]
}
