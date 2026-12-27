import { useQuery } from "@tanstack/react-query"
import { Link, Outlet, useParams } from "react-router"

import { Modal } from "@/components/modal"
import { DetailsSkeleton, Loading } from "@/components/skeletons"
import { History } from "@/components/history"
import { LoadProblem } from "@/components/load-problem"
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
    <Modal
      title={shift?.name ?? "Shift"}
      parent="/settings/attendance"
      isDetails
    >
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
      <Outlet />
    </Modal>
  )
}

function ShiftDetails({ shift, isUsual }: { shift: Shift; isUsual: boolean }) {
  const { mutate, error, isPending, reset } = useChangeAttendanceSettings()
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
            cancel={{
              run: (effectiveFrom, onSuccess) =>
                mutate(
                  { type: "cancelTimes", id: shift.id, effectiveFrom },
                  { onSuccess }
                ),
              error,
              isPending,
              reset,
            }}
            entries={shift.times.map((times) => ({
              effectiveFrom: times.effectiveFrom,
              content: describeTimes(times),
            }))}
          />
        </CardContent>
      </Card>
    </>
  )
}
