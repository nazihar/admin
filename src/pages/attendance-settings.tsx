import { useQuery } from "@tanstack/react-query"
import { Link } from "react-router"

import { DetailsSkeleton, ListSkeleton, Loading } from "@/components/skeletons"
import { CardColumns } from "@/components/card-columns"
import { DeviceStatus } from "@/components/device-status"
import { ListCard } from "@/components/list-card"
import { LoadProblem } from "@/components/load-problem"
import { SettingsBreadcrumb } from "@/components/settings-breadcrumb"
import { StatusBadge } from "@/components/status-badge"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/components/ui/item"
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
      <SettingsBreadcrumb page="Attendance" />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : data ? (
        <CardColumns>
          <Shifts shifts={data.shifts} />
          <div className="flex min-w-0 flex-col gap-4">
            <Device />
            <Punches />
            <Office
              usualShift={
                data.shifts.find(({ id }) => id === data.usualShiftId)?.name
              }
              startsOn={data.startsOn}
            />
          </div>
        </CardColumns>
      ) : (
        <Loading className="grid items-start gap-4 @2xl:grid-cols-2">
          <ListSkeleton title="Shifts" />
          <DetailsSkeleton title="Whole office" rows={2} />
        </Loading>
      )}
    </div>
  )
}

function Shifts({ shifts }: { shifts: Shift[] }) {
  return (
    <ListCard
      title="Shifts"
      empty="Nothing here yet."
      action={
        <Link to="/settings/attendance/shifts/new" className={cardButton}>
          Add shift
        </Link>
      }
    >
      {shifts.map((shift) => {
        const { startsAt, endsAt } = timesOn(shift, officeToday())
        return (
          <div role="listitem" key={shift.id}>
            <Item
              variant="outline"
              size="sm"
              render={<Link to={`/settings/attendance/shifts/${shift.id}`} />}
            >
              <ItemContent className="min-w-0">
                <ItemTitle>{shift.name}</ItemTitle>
                <ItemDescription>
                  {formatClock(startsAt)} to {formatClock(endsAt)}
                </ItemDescription>
              </ItemContent>
              {!shift.active && (
                <ItemActions>
                  <Badge variant="secondary">Off</Badge>
                </ItemActions>
              )}
            </Item>
          </div>
        )
      })}
    </ListCard>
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
