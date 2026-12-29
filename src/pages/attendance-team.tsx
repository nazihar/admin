import { useQuery } from "@tanstack/react-query"
import { PencilIcon, TableIcon } from "lucide-react"
import { Link } from "react-router"

import { ResetFilters } from "@/components/empty-state"
import { DataTable, type Column } from "@/components/data-table"
import { PersonName } from "@/components/person"
import { PageHeader } from "@/components/page-header"
import { FacetedFilter } from "@/components/faceted-filter"
import { ImportLink } from "@/components/import-link"
import { ListCount } from "@/components/list-count"
import { LoadProblem } from "@/components/load-problem"
import { PersonItem } from "@/components/person-item"
import { StatusBadge } from "@/components/status-badge"
import { DayPicker } from "@/components/date-pickers"
import { TableBar } from "@/components/table-bar"
import { buttonVariants } from "@/components/ui/button"
import { useFilters } from "@/hooks/use-filters"
import { useKeptDay } from "@/hooks/use-kept-date"
import { allows, choices, hasWords, text } from "@/lib/address-filters"
import { attendanceTeamQuery, useIsHr } from "@/lib/api"
import { describeDay, statusOf } from "@/lib/attendance-words"
import { badgeTones, statuses, type Status } from "@/lib/status"
import { cn } from "@/lib/utils"
import type { AttendanceTeam } from "../../shared/attendance"

const columns: Column<AttendanceTeam["people"][number]>[] = [
  {
    title: "Name",
    isLink: true,
    cell: ({ employee }) => (
      <PersonName name={employee.fullName} code={employee.code} />
    ),
  },
  { title: "Department", from: "medium", cell: ({ department }) => department },
  { title: "Day", isLong: true, cell: ({ day }) => describeDay(day) },
  {
    title: "Status",
    cell: ({ day }) => <StatusBadge status={statusOf(day)} />,
  },
]

const rules = {
  search: text("search"),
  departments: choices("department"),
  statuses: choices("status"),
}

/** One day of a manager's team, or of everyone for HR. */
export function AttendanceTeamPage() {
  const isHr = useIsHr()
  const [date, setDate] = useKeptDay()
  const { filters, change, isFiltered, reset } = useFilters(rules)
  const { search, departments, statuses: selected } = filters
  const { data, error, refetch } = useQuery(attendanceTeamQuery(date))

  const people = data?.people ?? []
  const statusesFound = [...new Set(people.map(({ day }) => statusOf(day)))]
  const found = ({ search, departments, statuses }: typeof filters) =>
    people.filter(
      ({ employee, department, day }) =>
        hasWords(search, employee.fullName, employee.code) &&
        allows(departments, department) &&
        allows(statuses, statusOf(day))
    )
  // A chosen status stays in the filter on a day when nobody has it.
  const options = [...new Set([...statusesFound, ...(selected as Status[])])]
  const shown = found(filters)
  // Each count ignores its own filter, so it shows what choosing it would add.
  const inAnyDepartment = found({ ...filters, departments: [] })
  const withAnyStatus = found({ ...filters, statuses: [] })
  const allDepartments = [
    ...new Set(people.map(({ department }) => department)),
  ].sort()

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        page={isHr ? "Attendance" : "Team attendance"}
        title={isHr ? "Everyone's attendance" : undefined}
        about={
          !error && (
            <ListCount
              count={data && shown.length}
              one="person"
              many="people"
            />
          )
        }
        actions={
          isHr && (
            <>
              <ImportLink to="/attendance/team/import" />
              <Link
                to="/attendance/team/report"
                className={cn(buttonVariants({ variant: "outline" }))}
              >
                <TableIcon />
                Monthly report
              </Link>
              <Link
                to={`/attendance/team/correct?date=${date}`}
                className={cn(buttonVariants({ variant: "outline" }))}
              >
                <PencilIcon />
                Correct this day
              </Link>
            </>
          )
        }
      />
      <TableBar
        search={{
          label: "Search employees",
          placeholder: "Name or ID",
          value: search,
          onChange: (search) => change({ search }),
        }}
        isFiltered={isFiltered}
        onReset={reset}
        view={<DayPicker date={date} onChange={setDate} />}
      >
        {allDepartments.length > 1 && (
          <FacetedFilter
            title="Department"
            options={allDepartments.map((name) => ({
              value: name,
              label: name,
              count: inAnyDepartment.filter(
                ({ department }) => department === name
              ).length,
            }))}
            selected={departments}
            onChange={(departments) => change({ departments })}
          />
        )}
        <FacetedFilter
          title="Status"
          options={options.map((status) => ({
            value: status,
            label: statuses[status].label,
            count: withAnyStatus.filter(({ day }) => statusOf(day) === status)
              .length,
            badgeClassName: badgeTones[statuses[status].tone],
          }))}
          selected={selected}
          onChange={(statuses) => change({ statuses })}
        />
      </TableBar>
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : (
        <DataTable
          label="Attendance"
          columns={columns}
          rows={data && shown}
          keyOf={({ employee }) => employee.code}
          linkTo={({ employee }) => `/employees/${employee.code}/attendance`}
          card={({ employee, day }) => (
            <PersonItem
              name={employee.fullName}
              code={employee.code}
              to={`/employees/${employee.code}/attendance`}
              description={describeDay(day)}
              badge={<StatusBadge status={statusOf(day)} />}
            />
          )}
          empty={
            people.length > 0
              ? {
                  title: "No one matches",
                  action: <ResetFilters onReset={reset} />,
                }
              : { title: "Nobody's attendance is counted on this day" }
          }
        />
      )}
    </div>
  )
}
