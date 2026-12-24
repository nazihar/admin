import { PersonItem } from "@/components/person-item"
import { StatusBadge } from "@/components/status-badge"
import { formatDay } from "@/lib/format"
import { suggestSectionLabels } from "@/lib/labels"
import type { RequestSummary } from "../../shared/requests"

export function RequestItem({ request }: { request: RequestSummary }) {
  const { id, employee, section, sentAt, status } = request

  return (
    <PersonItem
      name={employee.fullName}
      to={`/requests/${id}`}
      description={`${suggestSectionLabels[section]}, sent ${formatDay(sentAt)}`}
      badge={<StatusBadge status={status} />}
    />
  )
}
