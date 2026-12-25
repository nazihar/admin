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
import { recordPath } from "@/lib/record-tabs"

/** The way back to the list, and to the record from one of its forms. */
export function RecordBreadcrumb({
  code,
  form,
  part,
}: {
  code: string
  form?: string
  /** What the form changes, to go back to its tab. */
  part?: string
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
            <BreadcrumbLink render={<Link to={recordPath(code, part)} />}>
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
