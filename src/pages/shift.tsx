import { useQuery } from "@tanstack/react-query"
import { Link, useParams } from "react-router"

import { DetailsSkeleton, Loading } from "@/components/skeletons"
import { History } from "@/components/history"
import { LoadProblem } from "@/components/load-problem"
import { SettingsBreadcrumb } from "@/components/settings-breadcrumb"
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
  attendanceSettingsQuery,
  Refused,
  useChangeAttendanceSettings,
} from "@/lib/api"
import { describeTimes } from "@/lib/shifts"
import { cn } from "@/lib/utils"
import type { Shift } from "../../shared/attendance-settings"

const cardButton = cn(buttonVariants({ variant: "outline", size: "sm" }))

export function ShiftPage() {
  const { id } = useParams()
  const { data, error, refetch } = useQuery(attendanceSettingsQuery)
  const shift = data?.shifts.find((shift) => shift.id === id)

  return (
    <div className="flex flex-col gap-4">
      <SettingsBreadcrumb page={shift?.name ?? "Shift"} parent="attendance" />
      {shift ? (
        <ShiftDetails shift={shift} isUsual={shift.id === data?.usualShiftId} />
      ) : error || data ? (
        <LoadProblem
          error={error ?? new Refused({ error: "not_found" })}
          retry={refetch}
        />
      ) : (
        <Loading>
          <DetailsSkeleton title="Shift" rows={1} />
          <DetailsSkeleton title="Working hours" rows={2} />
        </Loading>
      )}
    </div>
  )
}

function ShiftDetails({ shift, isUsual }: { shift: Shift; isUsual: boolean }) {
  const { mutate, error } = useChangeAttendanceSettings()
  const path = `/settings/attendance/shifts/${shift.id}`

  return (
    <>
      <Card role="group" aria-label="Shift">
        <CardHeader className="border-b">
          <CardTitle>Shift</CardTitle>
          <CardAction>
            <Link to={`${path}/edit`} className={cardButton}>
              Edit
            </Link>
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2 text-sm">
          <span className="min-w-0 break-words">{shift.name}</span>
          {isUsual && <Badge variant="outline">Usual shift</Badge>}
          {!shift.active && <Badge variant="secondary">Off</Badge>}
        </CardContent>
      </Card>
      <Card role="group" aria-label="Working hours">
        <CardHeader className="border-b">
          <CardTitle>Working hours</CardTitle>
          <CardAction>
            <Link to={`${path}/times`} className={cardButton}>
              Change
            </Link>
          </CardAction>
        </CardHeader>
        <CardContent>
          <History
            onCancel={(effectiveFrom) =>
              mutate({ type: "cancelTimes", id: shift.id, effectiveFrom })
            }
            entries={shift.times.map((times) => ({
              effectiveFrom: times.effectiveFrom,
              content: describeTimes(times),
            }))}
          />
        </CardContent>
      </Card>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          The change wasn't cancelled. Reload the page, then try again.
        </p>
      )}
    </>
  )
}
