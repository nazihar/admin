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
  const words = search.toLowerCase().split(/\s+/).filter(Boolean)
  const allows = (chosen: string[], value: string) =>
    chosen.length === 0 || chosen.includes(value)

  return everything.filter(
    ({ name, type, tag, serialNumber, status, holder, location }) => {
      const text = [
        name,
        type,
        tag,
        serialNumber,
        holder?.fullName,
        holder?.code,
        location,
      ]
        .join(" ")
        .toLowerCase()
      return (
        allows(types, type) &&
        allows(statuses, status) &&
        words.every((word) => text.includes(word))
      )
    }
  )
}
