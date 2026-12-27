import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { XIcon } from "lucide-react"

import { DataTable, type Column } from "@/components/data-table"
import { ResetFilters } from "@/components/empty-state"
import { FacetedFilter } from "@/components/faceted-filter"
import { ListCount } from "@/components/list-count"
import { LoadProblem } from "@/components/load-problem"
import { OfficeSteps } from "@/components/office-actions"
import { PageHeader } from "@/components/page-header"
import { PersonName } from "@/components/person"
import { RequestRowCard } from "@/components/request-row-card"
import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import { officeRequestsQuery } from "@/lib/api"
import { formatDay } from "@/lib/format"
import { officeKindLabels } from "@/lib/labels"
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
    cell: (request) =>
      canHandle(request) && (
        // Above the link that covers the row. Under each other in a narrow table.
        <div className="relative z-10 flex w-fit flex-col gap-2 @4xl:flex-row">
          <OfficeSteps request={request} size="sm" />
        </div>
      ),
  },
]

/** What employees ask of IT: what is open first, and the oldest on top. */
export function OfficeRequestsPage() {
  const { data, error, refetch } = useQuery(officeRequestsQuery)
  const [kinds, setKinds] = useState<string[]>([])
  const [chosenStatuses, setChosenStatuses] = useState<string[]>([])
  const everything = data ?? []
  const reset = () => {
    setKinds([])
    setChosenStatuses([])
  }

  const allows = (chosen: string[], value: string) =>
    chosen.length === 0 || chosen.includes(value)
  // Each count ignores its own filter, so it shows what choosing it would add.
  const ofAnyKind = everything.filter((one) =>
    allows(chosenStatuses, one.status)
  )
  const withAnyStatus = everything.filter((one) =>
    allows(kinds, one.officeKind)
  )
  const shown = ofAnyKind.filter((one) => allows(kinds, one.officeKind))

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
            count={data?.filter(canHandle).length}
            one="open request"
            many="open requests"
          />
        }
      />
      <div className="flex flex-wrap items-center gap-2">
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
          selected={chosenStatuses}
          onChange={setChosenStatuses}
        />
        <FacetedFilter
          title="Kind"
          options={officeKinds.map((kind) => ({
            value: kind,
            label: officeKindLabels[kind],
            count: ofAnyKind.filter((one) => one.officeKind === kind).length,
          }))}
          selected={kinds}
          onChange={setKinds}
        />
        {kinds.length + chosenStatuses.length > 0 && (
          <Button variant="ghost" onClick={reset}>
            Reset
            <XIcon />
          </Button>
        )}
      </div>
      <DataTable
        label="Office requests"
        columns={columns}
        rows={data && shown}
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
