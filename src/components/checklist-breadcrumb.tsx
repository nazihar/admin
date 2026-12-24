import { Link } from "react-router"

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"

/** The way back to all checklists, through the one it belongs to. */
export function ChecklistBreadcrumb({
  page,
  checklist,
}: {
  page: string
  checklist?: { id: string; name: string }
}) {
  return (
    <Breadcrumb>
      <BreadcrumbList>
        <BreadcrumbItem>
          <BreadcrumbLink render={<Link to="/checklists" />}>
            Checklists
          </BreadcrumbLink>
        </BreadcrumbItem>
        <BreadcrumbSeparator />
        {checklist && (
          <>
            <BreadcrumbItem>
              <BreadcrumbLink
                render={<Link to={`/checklists/${checklist.id}`} />}
              >
                {checklist.name}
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
