import { TableBar } from "@/components/table-bar"
import { FacetedFilter } from "@/components/faceted-filter"
import { badgeTones, requestStatus, statuses, type Status } from "@/lib/status"
import type { RequestSummary } from "../../shared/requests"

const order: Status[] = [
  "pending",
  "waitingManager",
  "waitingHr",
  "new",
  "inProgress",
  "approved",
  "done",
  "refused",
  "withdrawn",
  "cancelled",
]

/** Filters a table of requests by the statuses that it has. */
export function RequestFilter({
  requests,
  selected,
  onChange,
}: {
  requests: RequestSummary[]
  selected: string[]
  onChange: (selected: string[]) => void
}) {
  const options = order
    .map((status) => ({
      value: status,
      label: statuses[status].label,
      badgeClassName: badgeTones[statuses[status].tone],
      count: requests.filter((one) => requestStatus(one) === status).length,
    }))
    .filter(({ value, count }) => count > 0 || selected.includes(value))

  return (
    <TableBar isFiltered={selected.length > 0} onReset={() => onChange([])}>
      <FacetedFilter
        title="Status"
        options={options}
        selected={selected}
        onChange={onChange}
      />
    </TableBar>
  )
}
