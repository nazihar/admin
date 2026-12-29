import type { ReactNode } from "react"

import { RowCard } from "@/components/row-card"
import { StatusBadge } from "@/components/status-badge"
import { requestStatus } from "@/lib/status"
import type { RequestSummary } from "../../shared/requests"

/** A row of a table of requests, on a phone. */
export function RequestRowCard({
  request,
  to,
  title,
  description,
  actions,
}: {
  request: RequestSummary
  to: string
  title: ReactNode
  description: string
  /** Buttons, if anything can be done. */
  actions?: ReactNode
}) {
  return (
    <RowCard
      title={title}
      description={description}
      to={to}
      badge={<StatusBadge status={requestStatus(request)} />}
      buttons={actions}
    />
  )
}
