import { useQuery } from "@tanstack/react-query"

import { DataTable, type Column } from "@/components/data-table"
import { PersonName } from "@/components/person"
import { PageHeader } from "@/components/page-header"
import { ListCount } from "@/components/list-count"
import { LoadProblem } from "@/components/load-problem"
import { PersonItem } from "@/components/person-item"
import { MonthPicker } from "@/components/date-pickers"
import { ResetFilters } from "@/components/empty-state"
import { FacetedFilter } from "@/components/faceted-filter"
import { ExportButton } from "@/components/export-button"
import { TableBar } from "@/components/table-bar"
import { useFilters } from "@/hooks/use-filters"
import { allows, choices, hasWords, text } from "@/lib/address-filters"
import { useKeptMonth } from "@/hooks/use-kept-date"
import { attendanceReportQuery } from "@/lib/api"
import { reportSheets, workedMinutes } from "@/lib/attendance-file"
import { formatMinutes } from "@/lib/attendance-words"
import { download, makeExcel } from "@/lib/excel"
import { formatCount, formatDays } from "@/lib/format"
import type { AttendanceReportPart } from "../../shared/attendance"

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

const problemLabels = {
  absent: "Absent",
  late: "Late",
  missing: "Punch missing",
}
const problemNames = Object.keys(
  problemLabels
) as (keyof typeof problemLabels)[]

const rules = {
  search: text("search"),
  departments: choices("department"),
  problems: choices("had", { known: problemNames }),
}

/** Everyone's totals of a month, for HR. */
export function AttendanceReportPage() {
  const [month, setMonth] = useKeptMonth()
  const { data, error, refetch } = useQuery(attendanceReportQuery(month))
  const { filters, change, isFiltered, reset } = useFilters(rules)
  const people = data ?? []
  const found = ({ search, departments, problems }: typeof filters) =>
    people.filter(
      ({ employee, department, totals }) =>
        hasWords(search, employee.fullName, employee.code) &&
        allows(departments, department) &&
        (problems.length === 0 ||
          problemNames.some(
            (name) => problems.includes(name) && totals[name] > 0
          ))
    )
  const shown = found(filters)
  // Each count ignores its own filter, so it shows what choosing it would add.
  const inAnyDepartment = found({ ...filters, departments: [] })
  const withAnyDays = found({ ...filters, problems: [] })
  const departments = [
    ...new Set(people.flatMap(({ department }) => department ?? [])),
  ].sort()

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        parents={[{ to: "/attendance/team", label: "Attendance" }]}
        page="Monthly attendance report"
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
          !error && (
            <ExportButton
              disabled={shown.length === 0}
              save={async () =>
                download(
                  await makeExcel(reportSheets(shown)),
                  `attendance-${month}.xlsx`
                )
              }
            />
          )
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
        view={<MonthPicker month={month} onChange={setMonth} />}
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
        <FacetedFilter
          title="Days with"
          options={problemNames.map((name) => ({
            value: name,
            label: problemLabels[name],
            count: withAnyDays.filter(({ totals }) => totals[name] > 0).length,
          }))}
          selected={filters.problems}
          onChange={(problems) => change({ problems })}
        />
      </TableBar>
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : (
        <DataTable
          label="Totals"
          columns={columns}
          rows={data && shown}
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
          empty={
            people.length > 0
              ? {
                  title: "No one matches",
                  action: <ResetFilters onReset={reset} />,
                }
              : { title: "No days are counted in this month" }
          }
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
