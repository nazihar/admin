import { FacetedFilter } from "@/components/faceted-filter"
import { TableBar } from "@/components/table-bar"
import type { useFilters } from "@/hooks/use-filters"
import { allows, choices, hasWords, text } from "@/lib/address-filters"
import { requestKindLabels } from "@/lib/labels"
import { detailsOf, titleOf } from "@/lib/request-words"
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
const kinds = Object.keys(requestKindLabels) as RequestSummary["kind"][]

export const requestRules = {
  search: text("search"),
  kinds: choices("kind", { known: kinds }),
  statuses: choices("status", { known: order }),
}
type Kept = ReturnType<typeof useFilters<typeof requestRules>>

export const findRequests = (
  requests: RequestSummary[],
  { search, kinds, statuses }: Kept["filters"]
) =>
  requests.filter(
    (request) =>
      allows(kinds, request.kind) &&
      allows(statuses, requestStatus(request)) &&
      hasWords(
        search,
        request.employee.fullName,
        request.employee.code,
        titleOf(request),
        detailsOf(request)
      )
  )

/** Above a table of requests, with the kinds and statuses that it has. */
export function RequestFilter({
  requests,
  kept: { filters, change, reset, isFiltered },
  placeholder,
}: {
  requests: RequestSummary[]
  kept: Kept
  placeholder: string
}) {
  // Each count ignores its own filter, so it shows what choosing it would add.
  const ofAnyKind = findRequests(requests, { ...filters, kinds: [] })
  const withAnyStatus = findRequests(requests, { ...filters, statuses: [] })
  const kindsHere = kinds.filter(
    (kind) =>
      filters.kinds.includes(kind) || requests.some((one) => one.kind === kind)
  )
  const statusesHere = order.filter(
    (status) =>
      filters.statuses.includes(status) ||
      requests.some((one) => requestStatus(one) === status)
  )

  return (
    <TableBar
      search={{
        label: "Search requests",
        placeholder,
        value: filters.search,
        onChange: (search) => change({ search }),
      }}
      isFiltered={isFiltered}
      onReset={reset}
    >
      <FacetedFilter
        title="Kind"
        options={kindsHere.map((kind) => ({
          value: kind,
          label: requestKindLabels[kind],
          count: ofAnyKind.filter((one) => one.kind === kind).length,
        }))}
        selected={filters.kinds}
        onChange={(kinds) => change({ kinds })}
      />
      <FacetedFilter
        title="Status"
        options={statusesHere.map((status) => ({
          value: status,
          label: statuses[status].label,
          badgeClassName: badgeTones[statuses[status].tone],
          count: withAnyStatus.filter((one) => requestStatus(one) === status)
            .length,
        }))}
        selected={filters.statuses}
        onChange={(statuses) => change({ statuses })}
      />
    </TableBar>
  )
}
