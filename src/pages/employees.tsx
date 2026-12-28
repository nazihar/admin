import { useQuery } from "@tanstack/react-query"
import { DownloadIcon, UploadIcon, UserPlusIcon } from "lucide-react"
import { Link } from "react-router"

import { ResetFilters } from "@/components/empty-state"
import { PageHeader } from "@/components/page-header"
import { DataTable, type Column } from "@/components/data-table"
import { ListCount } from "@/components/list-count"
import { PersonItem } from "@/components/person-item"
import { FacetedFilter } from "@/components/faceted-filter"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { StatusBadge } from "@/components/status-badge"
import { TableBar } from "@/components/table-bar"
import { buttonVariants } from "@/components/ui/button"
import { useFilters } from "@/hooks/use-filters"
import { choices, hasFilters, text } from "@/lib/address-filters"
import { employeesQuery, useIsHr } from "@/lib/api"
import { findEmployees } from "@/lib/find-employees"
import { cn } from "@/lib/utils"
import { badgeTones, statuses } from "@/lib/status"
import type { EmployeeSummary } from "../../shared/employees"
import { employmentStatuses } from "../../shared/employment"

const rules = {
  search: text("search"),
  departments: choices("department"),
  locations: choices("location"),
  // People who left show once HR asks for them.
  statuses: choices("status", {
    known: employmentStatuses,
    start: employmentStatuses.filter((status) => status !== "left"),
  }),
}

export function EmployeesPage() {
  const { data: everyone, error, refetch } = useQuery(employeesQuery)

  if (error) {
    return (
      <>
        <PageHeader page="Employees" />
        <LoadProblem error={error} retry={refetch} />
      </>
    )
  }
  return <EmployeeList everyone={everyone} />
}

const columns: Column<EmployeeSummary>[] = [
  { title: "ID", from: "medium", cell: ({ code }) => code },
  {
    title: "Name",
    isLink: true,
    cell: ({ fullName, code }) => <PersonName name={fullName} code={code} />,
  },
  { title: "Designation", cell: ({ designation }) => designation },
  { title: "Department", from: "medium", cell: ({ department }) => department },
  { title: "Email", from: "large", cell: ({ companyEmail }) => companyEmail },
]
const statusColumn: Column<EmployeeSummary> = {
  title: "Status",
  cell: ({ status }) => status && <StatusBadge status={status} />,
}

function EmployeeList({
  everyone: loaded,
}: {
  everyone: EmployeeSummary[] | undefined
}) {
  const everyone = loaded ?? []
  const isHr = useIsHr()
  const { filters: kept, change, reset, isFiltered } = useFilters(rules)
  // Only HR has this filter.
  const filters = isHr ? kept : { ...kept, statuses: [] }
  const people = findEmployees(everyone, filters)
  const locations = [
    ...new Set(everyone.flatMap(({ location }) => location ?? [])),
  ].sort()
  const departments = [
    ...new Set(everyone.flatMap(({ department }) => department ?? [])),
  ].sort()

  // Each count ignores its own filter, so it shows what choosing it would add.
  const inAnyDepartment = findEmployees(everyone, {
    ...filters,
    departments: [],
  })
  const inAnyLocation = findEmployees(everyone, { ...filters, locations: [] })
  const withAnyStatus = findEmployees(everyone, { ...filters, statuses: [] })

  return (
    <>
      <PageHeader
        page="Employees"
        about={
          <ListCount
            count={loaded && people.length}
            one="person"
            many="people"
          />
        }
        actions={
          isHr && (
            <>
              <Link
                to="/employees/import"
                className={cn(buttonVariants({ variant: "outline" }))}
              >
                <UploadIcon />
                Import
              </Link>
              <Link
                to="/employees/export"
                className={cn(buttonVariants({ variant: "outline" }))}
              >
                <DownloadIcon />
                Export
              </Link>
              <Link to="/employees/new" className={cn(buttonVariants())}>
                <UserPlusIcon />
                Add employee
              </Link>
            </>
          )
        }
      />
      <TableBar
        search={{
          label: "Search employees",
          placeholder: "Name, ID, email or phone",
          value: filters.search,
          onChange: (search) => change({ search }),
        }}
        isFiltered={isHr ? isFiltered : hasFilters(rules, filters)}
        onReset={reset}
      >
        <FacetedFilter
          title="Department"
          options={departments.map((name) => ({
            value: name,
            label: name,
            count: inAnyDepartment.filter(
              (person) => person.department === name
            ).length,
          }))}
          selected={filters.departments}
          onChange={(departments) => change({ departments })}
        />
        {(locations.length > 1 || filters.locations.length > 0) && (
          <FacetedFilter
            title="Location"
            options={locations.map((name) => ({
              value: name,
              label: name,
              count: inAnyLocation.filter(({ location }) => location === name)
                .length,
            }))}
            selected={filters.locations}
            onChange={(locations) => change({ locations })}
          />
        )}
        {isHr && (
          <FacetedFilter
            title="Status"
            options={employmentStatuses.map((status) => ({
              value: status,
              label: statuses[status].label,
              badgeClassName: badgeTones[statuses[status].tone],
              count: withAnyStatus.filter((person) => person.status === status)
                .length,
            }))}
            selected={filters.statuses}
            onChange={(statuses) => change({ statuses })}
          />
        )}
      </TableBar>

      <DataTable
        label="Employees"
        columns={isHr ? [...columns, statusColumn] : columns}
        rows={loaded && people}
        keyOf={({ id }) => id}
        linkTo={({ code }) => `/employees/${code}`}
        card={(person) => (
          <PersonItem
            name={person.fullName}
            code={person.code}
            to={`/employees/${person.code}`}
            description={
              <>
                {[person.designation, person.department]
                  .filter(Boolean)
                  .join(", ")}
                <br />
                <span className="text-xs">{person.code}</span>
              </>
            }
            badge={
              isHr && person.status && <StatusBadge status={person.status} />
            }
          />
        )}
        empty={{
          title: "No one matches",
          help:
            filters.statuses.length > 0
              ? "People who left show once you choose that under Status."
              : "Try fewer words or reset the filters.",
          action: <ResetFilters onReset={reset} />,
        }}
      />
    </>
  )
}
