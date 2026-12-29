import { useQuery } from "@tanstack/react-query"
import { CalendarDaysIcon } from "lucide-react"
import { Link } from "react-router"

import { ResetFilters } from "@/components/empty-state"
import { DataTable } from "@/components/data-table"
import { ImportLink } from "@/components/import-link"
import { ListCount } from "@/components/list-count"
import { PageHeader } from "@/components/page-header"
import { FacetedFilter } from "@/components/faceted-filter"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { PersonItem } from "@/components/person-item"
import { ExportButton } from "@/components/export-button"
import { TableBar } from "@/components/table-bar"
import { buttonVariants } from "@/components/ui/button"
import { useFilters } from "@/hooks/use-filters"
import { choices, text } from "@/lib/address-filters"
import { balanceSheetQuery, exportBalances, useIsHr } from "@/lib/api"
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

const rules = { search: text("search"), departments: choices("department") }

const nothing: LeaveBalanceSheet = { types: [], people: [] }

function Balances({ sheet: loaded }: { sheet: LeaveBalanceSheet | undefined }) {
  const isHr = useIsHr()
  const sheet = loaded ?? nothing
  const { filters, change, reset, isFiltered } = useFilters(rules)

  const { types } = sheet
  const everyone = sheet.people.map((person) => ({
    ...person,
    code: formatEmployeeCode(person.number),
  }))
  const people = findEmployees(everyone, filters)
  // The count ignores its own filter, so it shows what choosing it would add.
  const inAnyDepartment = findEmployees(everyone, {
    ...filters,
    departments: [],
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
              <>
                <ImportLink to="/leave/team/import" />
                <ExportButton
                  disabled={people.length === 0}
                  save={async () =>
                    downloadBalances(
                      await exportBalances(people.map(({ number }) => number))
                    )
                  }
                />
              </>
            )}
            <Link
              to="/leave/team/calendar"
              className={cn(buttonVariants({ variant: "outline" }))}
            >
              <CalendarDaysIcon />
              Who is away
            </Link>
          </>
        }
      />
      <TableBar
        search={{
          label: "Search employees",
          placeholder: "Name or ID",
          value: filters.search,
          onChange: (search) => change({ search }),
        }}
        isFiltered={isFiltered}
        onReset={reset}
      >
        <FacetedFilter
          title="Department"
          options={departments.map((name) => ({
            value: name,
            label: name,
            count: inAnyDepartment.filter(
              ({ department }) => department === name
            ).length,
          }))}
          selected={filters.departments}
          onChange={(departments) => change({ departments })}
        />
      </TableBar>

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
          action: <ResetFilters onReset={reset} />,
        }}
      />
    </>
  )
}
