import { useQuery } from "@tanstack/react-query"

import { Breadcrumbs } from "@/components/breadcrumbs"
import { employeeQuery, useIsHr } from "@/lib/api"
import { recordPath } from "@/lib/record-tabs"

/** The way back to the list, and to the record from one of its pages. */
export function RecordBreadcrumb({
  code,
  page,
  part,
}: {
  /** Left out until the page knows whose it is. */
  code: string | undefined
  /** Left out for the record itself. */
  page?: string
  /** What the page is about, to go back to its tab. */
  part?: string
}) {
  const isHr = useIsHr()
  const { data: record } = useQuery({
    ...employeeQuery(code ?? ""),
    enabled: code !== undefined,
  })
  const name = record?.identity.fullName ?? code ?? ""

  return (
    <Breadcrumbs
      parents={[
        { to: "/employees", label: isHr ? "Employees" : "Directory" },
        ...(page && code ? [{ to: recordPath(code, part), label: name }] : []),
      ]}
      page={page ?? name}
    />
  )
}
