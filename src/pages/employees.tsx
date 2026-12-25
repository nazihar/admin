import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import {
  DownloadIcon,
  SearchIcon,
  UploadIcon,
  UserPlusIcon,
  XIcon,
} from "lucide-react"
import { Link } from "react-router"

import { FacetedFilter } from "@/components/faceted-filter"
import { LoadProblem } from "@/components/load-problem"
import { PersonAvatar, PersonName } from "@/components/person"
import { StatusBadge } from "@/components/status-badge"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { employeesQuery, useIsHr } from "@/lib/api"
import { findEmployees, type Filters } from "@/lib/find-employees"
import { cn } from "@/lib/utils"
import { badgeTones, statuses } from "@/lib/status"
import type { EmployeeSummary } from "../../shared/employees"
import { employmentStatuses } from "../../shared/employment"

const noFilters: Filters = { search: "", departments: [], statuses: [] }

export function EmployeesPage() {
  const { data: everyone, error, refetch } = useQuery(employeesQuery)

  if (error) return <LoadProblem error={error} retry={refetch} />
  if (!everyone) return <Skeleton className="h-64" aria-label="Loading" />
  return <EmployeeList everyone={everyone} />
}

function EmployeeList({ everyone }: { everyone: EmployeeSummary[] }) {
  const isHr = useIsHr()
  const [filters, setFilters] = useState(noFilters)
  const people = findEmployees(everyone, filters)
  const departments = [
    ...new Set(everyone.flatMap(({ department }) => department ?? [])),
  ].sort()

  const change = (changes: Partial<Filters>) =>
    setFilters((current) => ({ ...current, ...changes }))

  // Each count ignores its own filter, so it shows what choosing it would add.
  const inAnyDepartment = findEmployees(everyone, {
    ...filters,
    departments: [],
  })
  const withAnyStatus = findEmployees(everyone, { ...filters, statuses: [] })

  return (
    <>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <InputGroup className="basis-full sm:max-w-xs sm:basis-auto">
            <InputGroupAddon>
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput
              type="search"
              aria-label="Search employees"
              placeholder="Name, ID or designation"
              value={filters.search}
              onChange={(event) => change({ search: event.target.value })}
            />
          </InputGroup>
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
          {isHr && (
            <FacetedFilter
              title="Status"
              options={employmentStatuses.map((status) => ({
                value: status,
                label: statuses[status].label,
                badgeClassName: badgeTones[statuses[status].tone],
                count: withAnyStatus.filter(
                  (person) => person.status === status
                ).length,
              }))}
              selected={filters.statuses}
              onChange={(statuses) => change({ statuses })}
            />
          )}
          {filters.departments.length + filters.statuses.length > 0 && (
            <Button
              variant="ghost"
              onClick={() => change({ departments: [], statuses: [] })}
            >
              Reset
              <XIcon />
            </Button>
          )}
        </div>
        {isHr && (
          <div className="flex justify-end gap-2">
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
            <Link to="/employees/new" className={buttonVariants()}>
              <UserPlusIcon />
              Add employee
            </Link>
          </div>
        )}
      </div>

      <p role="status" className="text-xs text-muted-foreground">
        {people.length} {people.length === 1 ? "person" : "people"}
      </p>

      {people.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>No one matches</EmptyTitle>
            <EmptyDescription>
              Try fewer words or reset the filters.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <ItemGroup className="gap-2 md:hidden">
            {people.map((person) => (
              <div key={person.id} role="listitem">
                <Item
                  variant="outline"
                  size="sm"
                  render={<Link to={`/employees/${person.code}`} />}
                >
                  <ItemMedia>
                    <PersonAvatar name={person.fullName} code={person.code} />
                  </ItemMedia>
                  <ItemContent className="min-w-0">
                    <ItemTitle>{person.fullName}</ItemTitle>
                    <ItemDescription>
                      {[person.designation, person.department]
                        .filter(Boolean)
                        .join(", ")}
                    </ItemDescription>
                    <span className="text-xs text-muted-foreground">
                      {person.code}
                    </span>
                  </ItemContent>
                  {isHr && person.status && (
                    <ItemActions>
                      <StatusBadge status={person.status} />
                    </ItemActions>
                  )}
                </Item>
              </div>
            ))}
          </ItemGroup>

          <div className="hidden rounded-lg border md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>ID</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Designation</TableHead>
                  <TableHead>Department</TableHead>
                  <TableHead>Email</TableHead>
                  {isHr && <TableHead>Status</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {people.map((person) => (
                  <TableRow key={person.id} className="relative">
                    <TableCell className="tabular-nums">
                      {person.code}
                    </TableCell>
                    <TableCell className="font-medium">
                      {/* The link is stretched over the whole row. */}
                      <Link
                        to={`/employees/${person.code}`}
                        className="outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
                      >
                        <PersonName name={person.fullName} code={person.code} />
                      </Link>
                    </TableCell>
                    <TableCell>{person.designation}</TableCell>
                    <TableCell>{person.department}</TableCell>
                    <TableCell>{person.companyEmail}</TableCell>
                    {isHr && (
                      <TableCell>
                        {person.status && (
                          <StatusBadge status={person.status} />
                        )}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </>
  )
}
