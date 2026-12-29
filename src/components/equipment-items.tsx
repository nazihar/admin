import { RowList } from "@/components/row-list"

import { RowCard } from "@/components/row-card"
import { formatDate } from "@/lib/format"
import type { HeldEquipment } from "../../shared/equipment"

/** What a person has from the company. Few can open the details. */
export function EquipmentItems({
  equipment,
  canOpen,
}: {
  equipment: HeldEquipment[]
  canOpen: boolean
}) {
  return (
    <RowList>
      {equipment.map(({ id, name, type, tag, givenOn }) => (
        <RowCard
          key={id}
          title={name}
          description={
            <>
              {[type, tag].filter(Boolean).join(", ")}
              <br />
              Since {formatDate(givenOn)}
            </>
          }
          to={canOpen ? `/equipment/${id}` : null}
        />
      ))}
    </RowList>
  )
}
