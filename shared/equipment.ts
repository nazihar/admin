import type { PersonLink } from "./employees"

/** What someone chooses. The rest of its status follows from what happened. */
export const equipmentStates = ["in_use", "lost", "sold", "retired"] as const
export type EquipmentState = (typeof equipmentStates)[number]

export const equipmentStatuses = [
  "given",
  "shared",
  "available",
  "repair",
  "lost",
  "sold",
  "retired",
] as const
export type EquipmentStatus = (typeof equipmentStatuses)[number]

export type EquipmentSummary = {
  id: string
  name: string
  type: string
  /** The number on the company's own sticker, if it has one. */
  tag: string | null
  serialNumber: string | null
  status: EquipmentStatus
  /** Who has it now, also while it is being repaired. */
  holder: PersonLink | null
  /** Where it stands or is kept. */
  location: string | null
}

export type Repair = {
  id: string
  problem: string
  /** Who repairs it, such as a shop. */
  repairer: string | null
  startedOn: string
  /** Empty while it is being repaired. */
  endedOn: string | null
  work: string | null
  /** In whole taka. */
  cost: number | null
}
export type RepairValues = Omit<Repair, "id">

export type EquipmentDetails = EquipmentSummary & {
  typeId: string
  note: string | null
  state: EquipmentState
  /** For everyone, such as a printer, so nobody gets it. */
  shared: boolean
  purchasedOn: string | null
  /** In whole taka. */
  price: number | null
  supplier: string | null
  warrantyEndsOn: string | null
  /** Newest first, like the history. */
  repairs: Repair[]
  history: {
    id: string
    person: PersonLink
    /** Only HR can still open their record. */
    hasLeft: boolean
    givenOn: string
    returnedOn: string | null
    note: string | null
  }[]
}

export type EquipmentValues = Pick<
  EquipmentDetails,
  | "name"
  | "typeId"
  | "tag"
  | "serialNumber"
  | "note"
  | "location"
  | "shared"
  | "purchasedOn"
  | "price"
  | "supplier"
  | "warrantyEndsOn"
> & { state?: EquipmentState }

/** Something that a person has now. */
export type HeldEquipment = Pick<
  EquipmentSummary,
  "id" | "name" | "type" | "tag"
> & { givenOn: string }

export type EndingWarranty = Pick<EquipmentSummary, "id" | "name" | "tag"> & {
  endsOn: string
}

/** How long before its end a warranty shows on the home page. */
export const warrantyDays = 30

export const highestAmount = 100_000_000

export function equipmentStatus({
  state,
  isInRepair,
  shared,
  holder,
}: Pick<EquipmentDetails, "state" | "shared" | "holder"> & {
  isInRepair: boolean
}): EquipmentStatus {
  if (state !== "in_use") return state
  if (isInRepair) return "repair"
  if (holder) return "given"
  return shared ? "shared" : "available"
}
