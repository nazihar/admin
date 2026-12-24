import { Link } from "react-router"

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { useIsHr } from "@/lib/api"

/** The way back to the list, and to the record from one of its forms. */
export function RecordBreadcrumb({
  code,
  form,
}: {
  code: string
  form?: string
}) {
  const isHr = useIsHr()

  return (
    <Breadcrumb>
      <BreadcrumbList>
        <BreadcrumbItem>
          <BreadcrumbLink render={<Link to="/employees" />}>
            {isHr ? "Employees" : "Directory"}
          </BreadcrumbLink>
        </BreadcrumbItem>
        <BreadcrumbSeparator />
        <BreadcrumbItem>
          {form ? (
            <BreadcrumbLink render={<Link to={`/employees/${code}`} />}>
              {code}
            </BreadcrumbLink>
          ) : (
            <BreadcrumbPage>{code}</BreadcrumbPage>
          )}
        </BreadcrumbItem>
        {form && (
          <>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>{form}</BreadcrumbPage>
            </BreadcrumbItem>
          </>
        )}
      </BreadcrumbList>
    </Breadcrumb>
  )
}
