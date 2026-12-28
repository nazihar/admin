import type { PersonLink } from "./employees"
import type { EquipmentSummary } from "./equipment"
import type { UserName } from "./users"

export const officeKinds = [
  "equipment",
  "repair",
  "it_help",
  "stationery",
  "other",
] as const
export type OfficeKind = (typeof officeKinds)[number]

/** "pending" waits for the manager, and "new" for IT. */
export const officeStatuses = [
  "pending",
  "new",
  "in_progress",
  "done",
  "refused",
  "withdrawn",
] as const
export type OfficeStatus = (typeof officeStatuses)[number]

export const isOpen = (status: OfficeStatus) =>
  status === "pending" || status === "new" || status === "in_progress"

/** What someone asks of IT. */
export type OfficeSummary = {
  kind: "office"
  id: string
  officeKind: OfficeKind
  subject: string
  status: OfficeStatus
  /** The person who asked. */
  employee: PersonLink
  sentAt: string
  /** The last time that someone else did or wrote something. */
  decidedAt: string | null
  /** Whether that was after the person who asked last opened it. */
  hasNews: boolean
  /** New, or the person who asked wrote last. */
  needsIt: boolean
}

export type OfficeEvent = {
  id: number
  kind:
    | "message"
    | "approved"
    | "started"
    | "done"
    | "refused"
    | "reopened"
    | "withdrawn"
  at: string
  by: UserName
  message: string | null
}

export type OfficeRequests = { requests: OfficeSummary[]; hasOlder: boolean }

type Thing = Pick<EquipmentSummary, "id" | "name" | "tag">

export type OfficeDetails = OfficeSummary & {
  isMine: boolean
  details: string | null
  /** What has to be repaired. */
  equipment: Thing | null
  /** What the person got. */
  givenEquipment: Thing | null
  /** Oldest first. */
  events: OfficeEvent[]
  /** New equipment without the manager's approval, who couldn't answer. */
  skippedManager: boolean
  /** As the manager. */
  canApprove: boolean
  /** As IT: start it, finish it or refuse it. */
  canHandle: boolean
  /** Nobody gives equipment to themselves. */
  canGive: boolean
  canWrite: boolean
}

export type NewOfficeRequest = {
  kind: OfficeKind
  subject: string
  details: string | null
  equipmentId: string | null
}
