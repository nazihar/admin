import { DataTable, type Column } from "@/components/data-table"
import { ResetFilters } from "@/components/empty-state"
import { ExportButton } from "@/components/export-button"
import { FacetedFilter } from "@/components/faceted-filter"
import { ListCount } from "@/components/list-count"
import { LoadProblem } from "@/components/load-problem"
import { OfficeSteps } from "@/components/office-actions"
import { PageHeader } from "@/components/page-header"
import { PersonName } from "@/components/person"
import { RequestRowCard } from "@/components/request-row-card"
import { StatusBadge } from "@/components/status-badge"
import { TableBar } from "@/components/table-bar"
import { useFilters } from "@/hooks/use-filters"
import { useOlder } from "@/hooks/use-older"
import { allows, choices, hasWords, text } from "@/lib/address-filters"
import { exportOfficeRequests, officeRequestsQuery } from "@/lib/api"
import { formatDay } from "@/lib/format"
import { officeKindLabels } from "@/lib/labels"
import { downloadRequests } from "@/lib/request-file"
import { titleOf } from "@/lib/request-words"
import { badgeTones, officeStatus, requestStatus, statuses } from "@/lib/status"
import {
  officeKinds,
  officeStatuses,
  type OfficeSummary,
} from "../../shared/office-requests"

const canHandle = ({ status }: OfficeSummary) =>
  status === "new" || status === "in_progress"

const columns: Column<OfficeSummary>[] = [
  {
    title: "Employee",
    isLink: true,
    cell: ({ employee }) => (
      <PersonName name={employee.fullName} code={employee.code} />
    ),
  },
  {
    title: "Request",
    isLong: true,
    cell: (request) => (
      <>
        <div>{request.subject}</div>
        <div className="text-muted-foreground">{titleOf(request)}</div>
      </>
    ),
  },
  { title: "Sent", from: "large", cell: ({ sentAt }) => formatDay(sentAt) },
  {
    title: "Status",
    cell: (request) => <StatusBadge status={requestStatus(request)} />,
  },
  {
    title: "Actions",
    isActions: true,
    cell: (request) =>
      canHandle(request) && <OfficeSteps request={request} size="sm" />,
  },
]

const rules = {
  search: text("search"),
  kinds: choices("kind", { known: officeKinds }),
  statuses: choices("status", { known: officeStatuses }),
}

/** What employees ask of IT: what is open first, and the oldest on top. */
export function OfficeRequestsPage() {
  const { filters, change, reset, isFiltered } = useFilters(rules)
  const { data, error, refetch, older } = useOlder(
    officeRequestsQuery,
    isFiltered,
    ({ hasOlder }) => hasOlder
  )
  const everything = data?.requests ?? []
  const found = ({ search, kinds, statuses }: typeof filters) =>
    everything.filter(
      (one) =>
        allows(kinds, one.officeKind) &&
        allows(statuses, one.status) &&
        hasWords(search, one.employee.fullName, one.employee.code, one.subject)
    )
  const shown = found(filters)
  // Each count ignores its own filter, so it shows what choosing it would add.
  const ofAnyKind = found({ ...filters, kinds: [] })
  const withAnyStatus = found({ ...filters, statuses: [] })

  if (error) {
    return (
      <>
        <PageHeader page="Office requests" />
        <LoadProblem error={error} retry={refetch} />
      </>
    )
  }
  return (
    <>
      <PageHeader
        page="Office requests"
        about={
          <ListCount
            count={data?.requests.filter(canHandle).length}
            one="open request"
            many="open requests"
          />
        }
        actions={
          <ExportButton
            disabled={shown.length === 0 || older.isLoading}
            save={async () =>
              downloadRequests(
                await exportOfficeRequests(
                  isFiltered ? shown.map(({ id }) => id) : null
                ),
                true
              )
            }
          />
        }
      />
      <TableBar
        search={{
          label: "Search requests",
          placeholder: "Person or subject",
          value: filters.search,
          onChange: (search) => change({ search }),
        }}
        isFiltered={isFiltered}
        onReset={reset}
      >
        <FacetedFilter
          title="Kind"
          options={officeKinds.map((kind) => ({
            value: kind,
            label: officeKindLabels[kind],
            count: ofAnyKind.filter((one) => one.officeKind === kind).length,
          }))}
          selected={filters.kinds}
          onChange={(kinds) => change({ kinds })}
        />
        <FacetedFilter
          title="Status"
          options={officeStatuses.map((status) => {
            const { label, tone } = statuses[officeStatus[status]]
            return {
              value: status,
              label,
              badgeClassName: badgeTones[tone],
              count: withAnyStatus.filter((one) => one.status === status)
                .length,
            }
          })}
          selected={filters.statuses}
          onChange={(statuses) => change({ statuses })}
        />
      </TableBar>
      <DataTable
        label="Office requests"
        columns={columns}
        rows={data && shown}
        older={older}
        keyOf={({ id }) => id}
        linkTo={({ id }) => `/office-requests/${id}`}
        card={(request) => (
          <RequestRowCard
            request={request}
            to={`/office-requests/${request.id}`}
            title={
              <PersonName
                name={request.employee.fullName}
                code={request.employee.code}
              />
            }
            description={`${titleOf(request)}, ${request.subject}`}
            actions={
              canHandle(request) && <OfficeSteps request={request} size="sm" />
            }
          />
        )}
        empty={
          everything.length === 0
            ? {
                title: "No requests yet",
                help: "When someone asks for equipment, a repair or help, it appears here.",
              }
            : {
                title: "Nothing matches",
                action: <ResetFilters onReset={reset} />,
              }
        }
      />
    </>
  )
}
