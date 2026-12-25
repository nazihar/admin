import { PersonItem } from "@/components/person-item"
import { StatusBadge } from "@/components/status-badge"
import { formatLeave } from "@/lib/format"
import type { Away } from "../../shared/leave-calendar"

/** Someone's leave. It opens the request for those who may read it. */
export function AwayItem({ away }: { away: Away }) {
  const { requestId, employee, typeName, isWaiting, ...dates } = away
  // On a single day, the part of the day is all that is worth adding.
  const period =
    dates.startsOn === dates.endsOn ? (dates.halfDay ?? "") : formatLeave(dates)

  return (
    <PersonItem
      name={employee.fullName}
      code={employee.code}
      to={typeName ? `/requests/${requestId}` : `/employees/${employee.code}`}
      description={[typeName ?? "Away", period].filter(Boolean).join(", ")}
      badge={isWaiting && <StatusBadge status="pending" />}
    />
  )
}
