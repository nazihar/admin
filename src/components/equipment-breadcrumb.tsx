import { Breadcrumbs } from "@/components/breadcrumbs"

/** The way back to all equipment, through the one it belongs to. */
export function EquipmentBreadcrumb({
  page,
  equipment,
}: {
  page: string
  equipment?: { id: string; name: string }
}) {
  return (
    <Breadcrumbs
      parents={[
        { to: "/equipment", label: "Equipment" },
        ...(equipment
          ? [{ to: `/equipment/${equipment.id}`, label: equipment.name }]
          : []),
      ]}
      page={page}
    />
  )
}
