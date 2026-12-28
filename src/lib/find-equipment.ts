import { allows, hasWords } from "@/lib/address-filters"
import type { EquipmentSummary } from "../../shared/equipment"

export type EquipmentFilters = {
  search: string
  /** Empty means every type, and the same for statuses. */
  types: string[]
  statuses: string[]
}

export function findEquipment(
  everything: EquipmentSummary[],
  { search, types, statuses }: EquipmentFilters
) {
  return everything.filter(
    ({ name, type, tag, serialNumber, status, holder, location }) =>
      allows(types, type) &&
      allows(statuses, status) &&
      hasWords(
        search,
        name,
        type,
        tag,
        serialNumber,
        holder?.fullName,
        holder?.code,
        location
      )
  )
}
