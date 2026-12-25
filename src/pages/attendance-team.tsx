import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { XIcon } from "lucide-react"
import { Link, useSearchParams } from "react-router"

import { FacetedFilter } from "@/components/faceted-filter"
import { ListCard } from "@/components/list-card"
import { LoadProblem } from "@/components/load-problem"
import { PersonItem } from "@/components/person-item"
import { StatusBadge } from "@/components/status-badge"
import { StepButtons } from "@/components/step-buttons"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Button, buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { attendanceTeamQuery, useIsHr } from "@/lib/api"
import { describeDay, statusOf } from "@/lib/attendance-words"
import { formatDate, weekdays } from "@/lib/format"
import { badgeTones, statuses, type Status } from "@/lib/status"
import { cn } from "@/lib/utils"
import { addDays } from "../../shared/leave-days"
import { officeToday } from "../../shared/today"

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
    <div className="flex max-w-3xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink render={<Link to="/attendance" />}>
                Attendance
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>{isHr ? "Everyone" : "Your team"}</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
        {isHr && (
          <div className="flex flex-wrap gap-2">
            <Link
              to="/attendance/report"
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
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <StepButtons
          unit="day"
          label={formatDate(date)}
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
      ) : data ? (
        <ListCard
          title={weekdays[new Date(date).getUTCDay()]}
          empty={
            people.length > 0
              ? "Nobody has this status."
              : "Nobody's attendance is counted on this day."
          }
        >
          {shown.map(({ employee, day }) => (
            <PersonItem
              key={employee.code}
              name={employee.fullName}
              code={employee.code}
              to={`/employees/${employee.code}/attendance`}
              description={describeDay(day)}
              badge={<StatusBadge status={statusOf(day)} />}
            />
          ))}
        </ListCard>
      ) : (
        <Skeleton className="h-64" aria-label="Loading" />
      )}
    </div>
  )
}
