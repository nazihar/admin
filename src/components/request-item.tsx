import { PersonItem } from "@/components/person-item"
import { StatusBadge } from "@/components/status-badge"
import { formatDate, formatDay, formatLeave } from "@/lib/format"
import { correctionLabels, suggestSectionLabels } from "@/lib/labels"
import { requestStatus } from "@/lib/status"
import type { RequestSummary } from "../../shared/requests"

export function RequestItem({ request }: { request: RequestSummary }) {
  const { id, employee, sentAt } = request

  return (
    <PersonItem
      name={employee.fullName}
      code={employee.code}
      to={`/requests/${id}`}
      description={
        request.kind === "leave"
          ? `${request.typeName}, ${formatLeave(request)}`
          : request.kind === "attendance_correction"
            ? `${correctionLabels[request.correction]}, ${formatDate(request.date)}`
            : `${suggestSectionLabels[request.section]}, sent ${formatDay(sentAt)}`
      }
      badge={<StatusBadge status={requestStatus(request)} />}
    />
  )
}
