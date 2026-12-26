import { useQuery } from "@tanstack/react-query"

import { PageHeader, type PageHeaderProps } from "@/components/page-header"
import { PersonName } from "@/components/person"
import { employeeQuery, useIsHr } from "@/lib/api"
import { recordPath } from "@/lib/record-tabs"

/** The top of a record, or of one of its pages, which says whose it is. */
export function RecordHeader({
  code,
  page,
  part,
  ...header
}: Omit<PageHeaderProps, "parents" | "page" | "person"> & {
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
  const person = record && {
    name: record.identity.fullName,
    code: record.identity.code,
  }
  const name = person?.name ?? code ?? ""

  return (
    <PageHeader
      parents={[
        { to: "/employees", label: isHr ? "Employees" : "Directory" },
        ...(page && code ? [{ to: recordPath(code, part), label: name }] : []),
      ]}
      page={page ?? name}
      {...(page ? { about: person && <PersonName {...person} /> } : { person })}
      {...header}
    />
  )
}
