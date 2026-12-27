import type { PersonLink } from "./employees"

export const equipmentStatuses = ["given", "available", "retired"] as const
export type EquipmentStatus = (typeof equipmentStatuses)[number]

export type EquipmentSummary = {
  id: string
  name: string
  type: string
  /** The number on the company's own sticker, if it has one. */
  tag: string | null
  serialNumber: string | null
  status: EquipmentStatus
  /** Who has it now. */
  holder: PersonLink | null
}

export type EquipmentDetails = EquipmentSummary & {
  typeId: string
  note: string | null
  /** Newest first. */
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
  "name" | "typeId" | "tag" | "serialNumber" | "note"
> & { active?: boolean }

/** Something that a person has now. */
export type HeldEquipment = Pick<
  EquipmentSummary,
  "id" | "name" | "type" | "tag"
> & { givenOn: string }

export function equipmentStatus(
  active: boolean,
  holder: PersonLink | null
): EquipmentStatus {
  if (holder) return "given"
  return active ? "available" : "retired"
}
