import type { ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { ClockIcon } from "lucide-react"
import { Link } from "react-router"

import { buttonVariants } from "@/components/ui/button"
import { homeAttendanceQuery } from "@/lib/api"
import { formatClock } from "@/lib/shifts"
import { cn } from "@/lib/utils"
import type { HomeAttendance } from "../../shared/home"
import { officeToday } from "../../shared/today"

const amberText = "text-amber-800 dark:text-amber-300"

/** Late without a punch, and nothing asked yet. */
export const needsFix = (attendance: HomeAttendance | undefined) =>
  Boolean(attendance?.today?.isNotIn && !attendance.today.isAsked)

const wordsOf = ({
  firstAt,
  isNotIn,
  isAsked,
}: NonNullable<HomeAttendance["today"]>) =>
  firstAt
    ? `Punched in at ${formatClock(firstAt)}`
    : isAsked
      ? "Attendance change sent"
      : isNotIn
        ? "No punch today"
        : "No punch yet today"

/** Under the title: whether today's punch arrived. */
export function OwnDay() {
  const { data } = useQuery(homeAttendanceQuery)
  if (!data?.today) return null

  return (
    <Link
      to="/attendance"
      className={cn(
        "inline-flex items-center gap-1.5 hover:underline",
        needsFix(data) && cn("font-medium", amberText)
      )}
    >
      <ClockIcon className="size-4" />
      {wordsOf(data.today)}
    </Link>
  )
}

/** Beside New request on a computer, and under the title on a phone. */
export function FixToday({ className }: { className?: string }) {
  const { data } = useQuery(homeAttendanceQuery)
  if (!needsFix(data)) return null

  return (
    <Link
      to={`/attendance/change?date=${officeToday()}`}
      className={cn(
        buttonVariants({ variant: "outline" }),
        "border-amber-600 dark:border-amber-600",
        amberText,
        className
      )}
    >
      <ClockIcon />
      Fix today's attendance
    </Link>
  )
}

/** The numbers open the attendance of the team, with only these people. */
export const TeamToday = ({
  team: { notIn, late, expected },
}: {
  team: NonNullable<HomeAttendance["team"]>
}) => (
  <div className="flex min-h-11 flex-wrap items-center gap-2 px-4 py-2">
    {notIn + late === 0 && (
      <span>{expected > 0 ? "Nobody is late so far" : "Everyone is in"}</span>
    )}
    {notIn > 0 && <TeamCount to="notIn">{notIn} not in yet</TeamCount>}
    {late > 0 && (
      <TeamCount to="late" className={amberText}>
        {late} late
      </TeamCount>
    )}
  </div>
)

const TeamCount = ({
  to,
  className,
  children,
}: {
  to: "notIn" | "late"
  className?: string
  children: ReactNode
}) => (
  <Link
    to={`/attendance/team?status=${to}`}
    className={cn(
      buttonVariants({ variant: "outline", size: "sm" }),
      className
    )}
  >
    {children}
  </Link>
)
