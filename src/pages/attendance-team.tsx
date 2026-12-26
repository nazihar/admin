import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { XIcon } from "lucide-react"
import { Link, useSearchParams } from "react-router"

import { ResetFilters } from "@/components/empty-state"
import { DataTable, type Column } from "@/components/data-table"
import { PersonName } from "@/components/person"
import { PageHeader } from "@/components/page-header"
import { FacetedFilter } from "@/components/faceted-filter"
import { LoadProblem } from "@/components/load-problem"
import { PersonItem } from "@/components/person-item"
import { StatusBadge } from "@/components/status-badge"
import { StepButtons } from "@/components/step-buttons"
import { Button, buttonVariants } from "@/components/ui/button"
import { attendanceTeamQuery, useIsHr } from "@/lib/api"
import { describeDay, statusOf } from "@/lib/attendance-words"
import { formatDate, weekdays } from "@/lib/format"
import { badgeTones, statuses, type Status } from "@/lib/status"
import { cn } from "@/lib/utils"
import type { AttendanceTeam } from "../../shared/attendance"
import { addDays } from "../../shared/leave-days"
import { officeToday } from "../../shared/today"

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

/** One day of a manager's team, or of everyone for HR. */
export function AttendanceTeamPage() {
  const isHr = useIsHr()
  const today = officeToday()
  const [address] = useSearchParams()
  const [date, setDate] = useState(address.get("date") || today)
  const [selected, setSelected] = useState<string[]>([])
  const { data, error, refetch } = useQuery(attendanceTeamQuery(date))

  const people = data?.people ?? []
  const found = [...new Set(people.map(({ day }) => statusOf(day)))]
  // A chosen status stays in the filter on a day when nobody has it.
  const options = [...new Set([...found, ...(selected as Status[])])]
  const shown = people.filter(
    ({ day }) => selected.length === 0 || selected.includes(statusOf(day))
  )

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        page={isHr ? "Attendance" : "Team attendance"}
        title={isHr ? "Everyone's attendance" : undefined}
        actions={
          isHr && (
            <>
              <Link
                to="/attendance/team/report"
                className={cn(buttonVariants({ variant: "outline" }))}
              >
                Monthly report
              </Link>
              <Link
                to={`/attendance/team/correct?date=${date}`}
                className={cn(buttonVariants({ variant: "outline" }))}
              >
                Correct this day
              </Link>
            </>
          )
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <StepButtons
          unit="day"
          label={`${weekdays[new Date(date).getUTCDay()].slice(0, 3)}, ${formatDate(date)}`}
          onBack={() => setDate(addDays(date, -1))}
          onForward={date < today ? () => setDate(addDays(date, 1)) : undefined}
        />
        <FacetedFilter
          title="Status"
          options={options.map((status) => ({
            value: status,
            label: statuses[status].label,
            count: people.filter(({ day }) => statusOf(day) === status).length,
            badgeClassName: badgeTones[statuses[status].tone],
          }))}
          selected={selected}
          onChange={setSelected}
        />
        {selected.length > 0 && (
          <Button variant="ghost" onClick={() => setSelected([])}>
            Reset
            <XIcon />
          </Button>
        )}
      </div>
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
                  title: "Nobody has this status",
                  action: <ResetFilters onReset={() => setSelected([])} />,
                }
              : { title: "Nobody's attendance is counted on this day" }
          }
        />
      )}
    </div>
  )
}
