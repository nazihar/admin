import { useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { DownloadIcon, SearchIcon, XIcon } from "lucide-react"
import { Link } from "react-router"

import { FacetedFilter } from "@/components/faceted-filter"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { PersonItem } from "@/components/person-item"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Button } from "@/components/ui/button"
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
import { ItemGroup } from "@/components/ui/item"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { balanceSheetQuery } from "@/lib/api"
import { findEmployees } from "@/lib/find-employees"
import { formatCount } from "@/lib/format"
import { downloadBalances } from "@/lib/leave-file"
import { formatEmployeeCode } from "../../shared/employee-code"
import type { LeaveBalanceSheet } from "../../shared/leave-import"

/** How many days everyone has left, for HR. */
export function LeaveBalancesPage() {
  const { data, error, refetch } = useQuery(balanceSheetQuery)

  return (
    <div className="flex flex-col gap-4">
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link to="/leave" />}>Leave</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Everyone's balances</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : data ? (
        <Balances sheet={data} />
      ) : (
        <Skeleton className="h-64" aria-label="Loading" />
      )}
    </div>
  )
}

function Balances({ sheet }: { sheet: LeaveBalanceSheet }) {
  const [search, setSearch] = useState("")
  const [chosen, setChosen] = useState<string[]>([])
  const file = useMutation({ mutationFn: () => downloadBalances(sheet) })

  const { types } = sheet
  const everyone = sheet.people.map((person) => ({
    ...person,
    code: formatEmployeeCode(person.number),
  }))
  const matching = findEmployees(everyone, {
    search,
    departments: [],
    statuses: [],
  })
  const people = findEmployees(matching, {
    search: "",
    departments: chosen,
    statuses: [],
  })
  const departments = [
    ...new Set(everyone.flatMap(({ department }) => department ?? [])),
  ].sort()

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
              placeholder="Name or ID"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </InputGroup>
          <FacetedFilter
            title="Department"
            options={departments.map((name) => ({
              value: name,
              label: name,
              count: matching.filter(({ department }) => department === name)
                .length,
            }))}
            selected={chosen}
            onChange={setChosen}
          />
          {chosen.length > 0 && (
            <Button variant="ghost" onClick={() => setChosen([])}>
              Reset
              <XIcon />
            </Button>
          )}
        </div>
        <Button
          variant="outline"
          className="self-end sm:self-auto"
          disabled={file.isPending}
          onClick={() => file.mutate()}
        >
          <DownloadIcon />
          Export to Excel
        </Button>
      </div>
      {file.error && (
        <p role="alert" className="text-sm text-destructive">
          The file wasn't made. Reload the page, then try again.
        </p>
      )}
      <p role="status" className="text-xs text-muted-foreground">
        {formatCount(people.length, "person", "people")}. Days left today,
        without taking off requests that still wait.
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
            {people.map(({ code, fullName, left }) => (
              <PersonItem
                key={code}
                name={fullName}
                code={code}
                to={`/employees/${code}/leave`}
                description={types
                  .map(({ id, name }) => `${name}: ${left[id]}`)
                  .join(", ")}
              />
            ))}
          </ItemGroup>

          <div className="hidden rounded-lg border md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>ID</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Department</TableHead>
                  {types.map(({ id, name }) => (
                    <TableHead key={id} className="text-right">
                      {name}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {people.map(({ code, fullName, department, left }) => (
                  <TableRow key={code} className="relative">
                    <TableCell className="tabular-nums">{code}</TableCell>
                    <TableCell className="font-medium">
                      {/* The link is stretched over the whole row. */}
                      <Link
                        to={`/employees/${code}/leave`}
                        className="outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
                      >
                        <PersonName name={fullName} code={code} />
                      </Link>
                    </TableCell>
                    <TableCell>{department}</TableCell>
                    {types.map(({ id }) => (
                      <TableCell key={id} className="text-right tabular-nums">
                        {left[id]}
                      </TableCell>
                    ))}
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
