import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Link, useParams } from "react-router"

import { Breadcrumbs } from "@/components/breadcrumbs"
import { DataTable, TableSkeleton, type Column } from "@/components/data-table"
import { DetailsSkeleton, Loading } from "@/components/skeletons"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { RecordBreadcrumb } from "@/components/record-breadcrumb"
import { StatusBadge } from "@/components/status-badge"
import { StepButtons } from "@/components/step-buttons"
import { buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/components/ui/item"
import { attendanceMonthQuery, meQuery } from "@/lib/api"
import { describeDay, statusOf } from "@/lib/attendance-words"
import { formatCount, formatDate, formatDays, weekdays } from "@/lib/format"
import { describeTimes } from "@/lib/shifts"
import { cn } from "@/lib/utils"
import {
  daysToCorrect,
  daysToEnter,
  type AttendanceDay,
  type AttendanceMonth,
} from "../../shared/attendance"
import { addDays } from "../../shared/leave-days"
import { officeToday } from "../../shared/today"

/** The signed-in person's own days. */
export function AttendancePage() {
  const { data: me } = useQuery(meQuery)

  return (
    <div className="flex flex-col gap-4">
      <Breadcrumbs page="Attendance" />
      {!me ? (
        <MonthSkeleton />
      ) : me.employee ? (
        <Month code={me.employee.code} isOwn />
      ) : (
        <Empty>
          <EmptyHeader>
            <EmptyDescription>
              This login has no employee record, so it has no attendance.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </div>
  )
}

/** Someone's days, for their manager and HR. */
export function EmployeeAttendancePage() {
  const { code = "" } = useParams()

  return (
    <div className="flex flex-col gap-4">
      <RecordBreadcrumb code={code} page="Attendance" />
      <Month code={code} />
    </div>
  )
}

function Month({ code, isOwn = false }: { code: string; isOwn?: boolean }) {
  const thisMonth = officeToday().slice(0, 7)
  const [month, setMonth] = useState(thisMonth)
  const { data, error, refetch } = useQuery(attendanceMonthQuery(code, month))
  const changePath = isOwn
    ? "/attendance/change"
    : data?.canCorrect
      ? `/employees/${code}/attendance/change`
      : null
  const move = (days: number) => () =>
    setMonth(addDays(`${month}-01`, days).slice(0, 7))

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <StepButtons
          unit="month"
          label={formatDate(`${month}-01`).slice(2)}
          onBack={move(-1)}
          onForward={month < thisMonth ? move(31) : undefined}
        />
        {isOwn && (
          <div className="flex flex-wrap gap-2">
            {data?.hasTeam && (
              <Link
                to="/attendance/team"
                className={cn(buttonVariants({ variant: "outline" }))}
              >
                Team
              </Link>
            )}
            <Link to="/attendance/change" className={cn(buttonVariants())}>
              Ask for a change
            </Link>
          </div>
        )}
        {!isOwn && data && (
          <PersonName name={data.employee.fullName} code={data.employee.code} />
        )}
        {changePath && !isOwn && (
          <Link
            to={changePath}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
          >
            Correct a day
          </Link>
        )}
      </div>
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : data ? (
        <>
          <Totals {...data} />
          <Days {...data} changePath={changePath} isOwn={isOwn} />
        </>
      ) : (
        <MonthSkeleton />
      )}
    </>
  )
}

function MonthSkeleton() {
  return (
    <Loading>
      <DetailsSkeleton title="Summary" />
      <TableSkeleton
        columns={[
          { title: "Day", isLink: true },
          { title: "What happened" },
          { title: "Status" },
        ]}
      />
    </Loading>
  )
}

function Totals({ totals, shift }: AttendanceMonth) {
  const rows = [
    ["Present", formatDays(totals.present)],
    ["Absent", formatDays(totals.absent)],
    ["On leave", formatDays(totals.leave)],
    ["Late", formatCount(totals.late, "time", "times")],
    ...(totals.missing > 0
      ? [["Punch missing", formatDays(totals.missing)]]
      : []),
  ]
  return (
    <Card role="group" aria-label="Summary">
      <CardHeader className="border-b">
        <CardTitle>Summary</CardTitle>
        <CardDescription>
          {shift.name}, {describeTimes(shift)}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  )
}

/** Such as "Sunday, 4 January". */
const nameOf = ({ date }: AttendanceDay) =>
  `${weekdays[new Date(date).getUTCDay()]}, ${formatDate(date).replace(/ \d+$/, "")}`

function Days({
  days,
  waiting,
  canCorrect,
  changePath,
  isOwn,
}: Pick<AttendanceMonth, "days" | "waiting" | "canCorrect"> & {
  /** The form to change a day, for whoever may use it. */
  changePath: string | null
  isOwn: boolean
}) {
  const daysBack = canCorrect ? daysToEnter : daysToCorrect
  const firstToChange = addDays(officeToday(), -daysBack)

  /** Opens the request about the day, or the form to send one. */
  function linkOf({ date, correctedBy }: AttendanceDay) {
    const requestId = waiting[date] ?? correctedBy
    if (requestId) return `/requests/${requestId}`
    return changePath && date >= firstToChange
      ? `${changePath}?date=${date}`
      : null
  }

  const wordsOf = (day: AttendanceDay) => {
    const canAsk =
      isOwn && day.result === "absent" && linkOf(day) && !waiting[day.date]
    return [
      describeDay(day),
      waiting[day.date] && "A change is waiting for an answer",
      canAsk && "Correct it or request leave",
    ]
      .filter(Boolean)
      .join(". ")
  }
  const dayColumns: Column<AttendanceDay>[] = [
    { title: "Day", isLink: true, cell: nameOf },
    { title: "What happened", isLong: true, cell: wordsOf },
    {
      title: "Status",
      cell: (day) => <StatusBadge status={statusOf(day)} />,
    },
  ]

  return (
    <DataTable
      label="Days"
      columns={dayColumns}
      rows={days}
      keyOf={({ date }) => date}
      linkTo={linkOf}
      card={(day) => {
        const to = linkOf(day)
        return (
          <div role="listitem">
            <Item
              variant="outline"
              size="sm"
              render={to ? <Link to={to} /> : undefined}
            >
              <ItemContent className="min-w-0">
                <ItemTitle>{nameOf(day)}</ItemTitle>
                <ItemDescription>{wordsOf(day)}</ItemDescription>
              </ItemContent>
              <ItemActions>
                <StatusBadge status={statusOf(day)} />
              </ItemActions>
            </Item>
          </div>
        )
      }}
      empty={{ title: "No days are counted in this month" }}
    />
  )
}
