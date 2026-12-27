import { PersonItem } from "@/components/person-item"
import { StatusBadge } from "@/components/status-badge"
import { titleOf } from "@/lib/request-words"
import { requestStatus } from "@/lib/status"
import type { OfficeSummary } from "../../shared/office-requests"

/** A request that IT has to do something about. The whole row opens it. */
export function OfficeRequestItem({ request }: { request: OfficeSummary }) {
  const { id, employee, subject } = request

  return (
    <PersonItem
      name={employee.fullName}
      code={employee.code}
      to={`/office-requests/${id}`}
      description={`${titleOf(request)}, ${subject}`}
      badge={<StatusBadge status={requestStatus(request)} />}
    />
  )
}
