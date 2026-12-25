import { useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { DownloadIcon } from "lucide-react"
import { Link } from "react-router"

import { ListCard } from "@/components/list-card"
import { LoadProblem } from "@/components/load-problem"
import { PersonItem } from "@/components/person-item"
import { StepButtons } from "@/components/step-buttons"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { attendanceReportQuery } from "@/lib/api"
import { reportSheets, workedMinutes } from "@/lib/attendance-file"
import { formatMinutes } from "@/lib/attendance-words"
import { download, makeExcel } from "@/lib/excel"
import { formatCount, formatDate, formatDays } from "@/lib/format"
import type { AttendanceReportPart } from "../../shared/attendance"
import { addDays } from "../../shared/leave-days"
import { officeToday } from "../../shared/today"

type Person = AttendanceReportPart["people"][number]

/** Everyone's totals of a month, for HR. */
export function AttendanceReportPage() {
  const thisMonth = officeToday().slice(0, 7)
  const [month, setMonth] = useState(thisMonth)
  const { data, error, refetch } = useQuery(attendanceReportQuery(month))
  const file = useMutation({
    mutationFn: async (people: Person[]) =>
      download(
        await makeExcel(reportSheets(people)),
        `attendance-${month}.xlsx`
      ),
  })
  const move = (days: number) => () =>
    setMonth(addDays(`${month}-01`, days).slice(0, 7))

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link to="/attendance/team" />}>
              Everyone
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Monthly report</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <StepButtons
          unit="month"
          label={formatDate(`${month}-01`).slice(2)}
          onBack={move(-1)}
          onForward={month < thisMonth ? move(31) : undefined}
        />
        <Button
          disabled={!data || data.length === 0 || file.isPending}
          onClick={() => data && file.mutate(data)}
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
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : data ? (
        <ListCard title="Totals" empty="No days are counted in this month.">
          {data.map((person) => (
            <PersonItem
              key={person.employee.code}
              name={person.employee.fullName}
              code={person.employee.code}
              to={`/employees/${person.employee.code}/attendance`}
              description={describeTotals(person)}
            />
          ))}
        </ListCard>
      ) : (
        <Skeleton className="h-64" aria-label="Loading" />
      )}
    </div>
  )
}

/** Such as "18 days present, 1 day absent, late 2 times, 160 h". */
function describeTotals(person: Person): string {
  const { present, absent, leave, missing, late } = person.totals
  return [
    `${formatDays(present)} present`,
    absent > 0 && `${formatDays(absent)} absent`,
    leave > 0 && `${formatDays(leave)} on leave`,
    missing > 0 && `${formatDays(missing)} with a punch missing`,
    late > 0 && `late ${formatCount(late, "time", "times")}`,
    formatMinutes(workedMinutes(person)),
  ]
    .filter(Boolean)
    .join(", ")
}
