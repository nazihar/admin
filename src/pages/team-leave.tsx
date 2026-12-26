import { useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { DownloadIcon, SearchIcon, XIcon } from "lucide-react"
import { Link } from "react-router"

import { ResetFilters } from "@/components/empty-state"
import { DataTable } from "@/components/data-table"
import { ListCount } from "@/components/list-count"
import { PageHeader } from "@/components/page-header"
import { FacetedFilter } from "@/components/faceted-filter"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { PersonItem } from "@/components/person-item"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import { balanceSheetQuery, useIsHr } from "@/lib/api"
import { findEmployees } from "@/lib/find-employees"
import { downloadBalances } from "@/lib/leave-file"
import { cn } from "@/lib/utils"
import { formatEmployeeCode } from "../../shared/employee-code"
import type { LeaveBalanceSheet } from "../../shared/leave-import"

/** How many days people have left: a manager's team, or everyone for HR. */
export function TeamLeavePage() {
  const isHr = useIsHr()
  const { data, error, refetch } = useQuery(balanceSheetQuery)

  if (error) {
    return (
      <>
        <PageHeader page={isHr ? "Leave" : "Team leave"} />
        <LoadProblem error={error} retry={refetch} />
      </>
    )
  }
  return <Balances sheet={data} />
}

const nothing: LeaveBalanceSheet = { types: [], people: [] }

function Balances({ sheet: loaded }: { sheet: LeaveBalanceSheet | undefined }) {
  const isHr = useIsHr()
  const sheet = loaded ?? nothing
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
      <PageHeader
        page={isHr ? "Leave" : "Team leave"}
        title={isHr ? "Everyone's leave" : undefined}
        about={
          <ListCount
            count={loaded && people.length}
            one="person"
            many="people"
            note="Days left today, without taking off requests that still wait."
          />
        }
        actions={
          <>
            {isHr && (
              <Button
                variant="outline"
                disabled={!loaded || file.isPending}
                onClick={() => file.mutate()}
              >
                <DownloadIcon />
                Export to Excel
              </Button>
            )}
            <Link
              to="/leave/team/calendar"
              className={cn(buttonVariants({ variant: "outline" }))}
            >
              Who is away
            </Link>
          </>
        }
      />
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
      </div>
      {file.error && (
        <p role="alert" className="text-sm text-destructive">
          The file wasn't made. Reload the page, then try again.
        </p>
      )}

      <DataTable
        label="Leave balances"
        columns={[
          { title: "ID", from: "large", cell: ({ code }) => code },
          {
            title: "Name",
            isLink: true,
            cell: ({ fullName, code }) => (
              <PersonName name={fullName} code={code} />
            ),
          },
          {
            title: "Department",
            from: "medium",
            cell: ({ department }) => department,
          },
          ...types.map(({ id, name }) => ({
            title: name,
            isNumber: true,
            cell: ({ left }: (typeof people)[number]) => left[id],
          })),
        ]}
        rows={loaded && people}
        keyOf={({ code }) => code}
        linkTo={({ code }) => `/employees/${code}/leave`}
        card={({ code, fullName, left }) => (
          <PersonItem
            name={fullName}
            code={code}
            to={`/employees/${code}/leave`}
            description={types
              .map(({ id, name }) => `${name}: ${left[id]}`)
              .join(", ")}
          />
        )}
        empty={{
          title: "No one matches",
          help: "Try fewer words or reset the filters.",
          action: (
            <ResetFilters
              onReset={() => {
                setSearch("")
                setChosen([])
              }}
            />
          ),
        }}
      />
    </>
  )
}
