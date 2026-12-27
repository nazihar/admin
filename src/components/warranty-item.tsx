import { RowCard } from "@/components/row-card"
import { formatDate } from "@/lib/format"
import type { EndingWarranty } from "../../shared/equipment"

/** Equipment whose warranty ends soon. The whole row opens it. */
export function WarrantyItem({ warranty }: { warranty: EndingWarranty }) {
  const { id, name, tag, endsOn } = warranty

  return (
    <RowCard
      to={`/equipment/${id}`}
      title={[name, tag].filter(Boolean).join(", ")}
      description={`Warranty ends on ${formatDate(endsOn)}`}
    />
  )
}
