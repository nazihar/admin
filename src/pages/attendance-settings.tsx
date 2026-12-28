import { useQuery } from "@tanstack/react-query"
import { PlusIcon, UploadIcon } from "lucide-react"
import { Link } from "react-router"

import { DetailsSkeleton, Loading } from "@/components/skeletons"
import { DeviceStatus } from "@/components/device-status"
import type { Column } from "@/components/data-table"
import { LoadProblem } from "@/components/load-problem"
import { RowCard } from "@/components/row-card"
import { SettingsHeader } from "@/components/settings-header"
import { StatusBadge } from "@/components/status-badge"
import { TableSection } from "@/components/table-section"
import { buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { attendanceSettingsQuery, deviceQuery } from "@/lib/api"
import { formatDate, formatMoment } from "@/lib/format"
import { formatClock } from "@/lib/shifts"
import { cn } from "@/lib/utils"
import { timesOn, type Shift } from "../../shared/attendance-settings"
import { officeToday } from "../../shared/today"

const cardButton = cn(buttonVariants({ variant: "outline", size: "sm" }))

export function AttendanceSettingsPage() {
  const { data, error, refetch } = useQuery(attendanceSettingsQuery)

  return (
    <div className="flex flex-col gap-4">
      <SettingsHeader page="Attendance" />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : data ? (
        <>
          <Shifts shifts={data.shifts} />
          <Office
            usualShift={
              data.shifts.find(({ id }) => id === data.usualShiftId)?.name
            }
            startsOn={data.startsOn}
          />
          <Device />
          <Punches />
        </>
      ) : (
        <Loading>
          <Shifts shifts={undefined} />
          <DetailsSkeleton title="Whole office" rows={2} />
        </Loading>
      )}
    </div>
  )
}

const hoursOf = (shift: Shift) => {
  const { startsAt, endsAt } = timesOn(shift, officeToday())
  return `${formatClock(startsAt)} to ${formatClock(endsAt)}`
}

const shiftColumns: Column<Shift>[] = [
  { title: "Name", isLink: true, cell: ({ name }) => name },
  { title: "Working hours", cell: hoursOf },
  {
    title: "Status",
    cell: ({ active }) => <StatusBadge status={active ? "on" : "off"} />,
  },
]

function Shifts({ shifts }: { shifts: Shift[] | undefined }) {
  return (
    <TableSection
      title="Shifts"
      empty="No shifts yet"
      action={
        <Link to="/settings/attendance/shifts/new" className={cardButton}>
          <PlusIcon />
          Add shift
        </Link>
      }
      columns={shiftColumns}
      rows={shifts}
      keyOf={({ id }) => id}
      linkTo={({ id }) => `/settings/attendance/shifts/${id}`}
      card={(shift) => (
        <RowCard
          to={`/settings/attendance/shifts/${shift.id}`}
          title={shift.name}
          description={hoursOf(shift)}
          badge={<StatusBadge status={shift.active ? "on" : "off"} />}
        />
      )}
    />
  )
}

function Device() {
  const { data } = useQuery(deviceQuery)
  const device = data?.devices[0]
  return (
    <Card role="group" aria-label="Attendance device">
      <CardHeader className="border-b">
        <CardTitle>Attendance device</CardTitle>
        <CardAction>
          <Link to="/settings/attendance/device" className={cardButton}>
            {data?.key ? "Open" : "Set up"}
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-2 text-sm">
        {device ? (
          <>
            <DeviceStatus device={device} />
            Last contact {formatMoment(device.seenAt)}
          </>
        ) : (
          data && (
            <>
              <StatusBadge status={data.key ? "waitingDevice" : "notSetUp"} />
              It can send its punches by itself.
            </>
          )
        )}
      </CardContent>
    </Card>
  )
}

function Punches() {
  return (
    <Card role="group" aria-label="Punches">
      <CardHeader className="border-b">
        <CardTitle>Punches</CardTitle>
        <CardAction>
          <Link to="/settings/attendance/punches" className={cardButton}>
            <UploadIcon />
            Import
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        Match the device's numbers to people, or bring in its file.
      </CardContent>
    </Card>
  )
}

function Office({
  usualShift,
  startsOn,
}: {
  usualShift: string | undefined
  startsOn: string
}) {
  const rows = [
    ["Usual shift", usualShift],
    ["Attendance is counted from", formatDate(startsOn)],
  ]
  return (
    <Card role="group" aria-label="Whole office">
      <CardHeader className="border-b">
        <CardTitle>Whole office</CardTitle>
        <CardAction>
          <Link to="/settings/attendance/office" className={cardButton}>
            Change
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          {rows.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="break-words">{value}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  )
}
