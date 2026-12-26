import { useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { DownloadIcon } from "lucide-react"

import { DataTable, type Column } from "@/components/data-table"
import { PersonName } from "@/components/person"
import { PageHeader } from "@/components/page-header"
import { LoadProblem } from "@/components/load-problem"
import { PersonItem } from "@/components/person-item"
import { StepButtons } from "@/components/step-buttons"
import { Button } from "@/components/ui/button"
import { attendanceReportQuery } from "@/lib/api"
import { reportSheets, workedMinutes } from "@/lib/attendance-file"
import { formatMinutes } from "@/lib/attendance-words"
import { download, makeExcel } from "@/lib/excel"
import { formatCount, formatDate, formatDays } from "@/lib/format"
import type { AttendanceReportPart } from "../../shared/attendance"
import { addDays } from "../../shared/leave-days"
import { officeToday } from "../../shared/today"

type Person = AttendanceReportPart["people"][number]

const columns: Column<Person>[] = [
  {
    title: "Name",
    isLink: true,
    cell: ({ employee }) => (
      <PersonName name={employee.fullName} code={employee.code} />
    ),
  },
  { title: "Present", isNumber: true, cell: ({ totals }) => totals.present },
  { title: "Absent", isNumber: true, cell: ({ totals }) => totals.absent },
  {
    title: "On leave",
    from: "medium",
    isNumber: true,
    cell: ({ totals }) => totals.leave,
  },
  {
    title: "Late",
    from: "medium",
    isNumber: true,
    cell: ({ totals }) => totals.late,
  },
  {
    title: "Punch missing",
    from: "large",
    isNumber: true,
    cell: ({ totals }) => totals.missing,
  },
  {
    title: "Worked",
    isNumber: true,
    cell: (person) => formatMinutes(workedMinutes(person)),
  },
]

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
    <div className="flex flex-col gap-4">
      <PageHeader
        parents={[{ to: "/attendance/team", label: "Attendance" }]}
        page="Monthly report"
        actions={
          !error && (
            <Button
              disabled={!data || data.length === 0 || file.isPending}
              onClick={() => data && file.mutate(data)}
            >
              <DownloadIcon />
              Export to Excel
            </Button>
          )
        }
      />
      <StepButtons
        unit="month"
        label={formatDate(`${month}-01`).slice(2)}
        onBack={move(-1)}
        onForward={month < thisMonth ? move(31) : undefined}
      />
      {file.error && (
        <p role="alert" className="text-sm text-destructive">
          The file wasn't made. Reload the page, then try again.
        </p>
      )}
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : (
        <DataTable
          label="Totals"
          columns={columns}
          rows={data}
          keyOf={({ employee }) => employee.code}
          linkTo={({ employee }) => `/employees/${employee.code}/attendance`}
          card={(person) => (
            <PersonItem
              name={person.employee.fullName}
              code={person.employee.code}
              to={`/employees/${person.employee.code}/attendance`}
              description={describeTotals(person)}
            />
          )}
          empty={{ title: "No days are counted in this month" }}
        />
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
