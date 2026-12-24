import { Link } from "react-router"

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"

/** The way back to all equipment, through the one it belongs to. */
export function EquipmentBreadcrumb({
  page,
  equipment,
}: {
  page: string
  equipment?: { id: string; name: string }
}) {
  return (
    <Breadcrumb>
      <BreadcrumbList>
        <BreadcrumbItem>
          <BreadcrumbLink render={<Link to="/equipment" />}>
            Equipment
          </BreadcrumbLink>
        </BreadcrumbItem>
        <BreadcrumbSeparator />
        {equipment && (
          <>
            <BreadcrumbItem>
              <BreadcrumbLink
                render={<Link to={`/equipment/${equipment.id}`} />}
              >
                {equipment.name}
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
          </>
        )}
        <BreadcrumbItem>
          <BreadcrumbPage>{page}</BreadcrumbPage>
        </BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
  )
}
