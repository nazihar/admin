import { ResetFilters } from "@/components/empty-state"
import { DataTable, type Column } from "@/components/data-table"
import { ListCount } from "@/components/list-count"
import { LoadProblem } from "@/components/load-problem"
import { NewRequestLink } from "@/components/new-request-link"
import { OwnRequestActions } from "@/components/own-request-actions"
import { PageHeader } from "@/components/page-header"
import {
  findRequests,
  RequestFilter,
  requestRules,
} from "@/components/request-filter"
import { RequestRowCard } from "@/components/request-row-card"
import { StatusBadge } from "@/components/status-badge"
import { useFilters } from "@/hooks/use-filters"
import { useOlder } from "@/hooks/use-older"
import { allRequestsQuery } from "@/lib/api"
import { formatDay } from "@/lib/format"
import { ownActions, ownPathOf, titleOf, wordsOf } from "@/lib/request-words"
import { requestStatus } from "@/lib/status"
import type { RequestSummary } from "../../shared/requests"

const columns: Column<RequestSummary>[] = [
  { title: "Request", isLink: true, cell: titleOf },
  { title: "Details", isLong: true, cell: wordsOf },
  { title: "Sent", from: "large", cell: ({ sentAt }) => formatDay(sentAt) },
  {
    title: "Status",
    cell: (request) => <StatusBadge status={requestStatus(request)} />,
  },
  {
    title: "Actions",
    isActions: true,
    cell: (request) => <OwnRequestActions request={request} />,
  },
]

/** What the signed-in person asked for. */
export function RequestsPage() {
  const kept = useFilters(requestRules)
  const {
    data: lists,
    error,
    refetch,
    older,
  } = useOlder(
    allRequestsQuery,
    kept.isFiltered,
    ({ hasOlder }) => hasOlder.mine
  )
  const shown = lists && findRequests(lists.mine, kept.filters)

  return (
    <>
      <PageHeader
        page="My requests"
        about={
          !error && (
            <ListCount count={shown?.length} one="request" many="requests" />
          )
        }
        mainOnPhone="plus"
        main={<NewRequestLink />}
      />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : (
        <>
          <RequestFilter
            requests={lists?.mine ?? []}
            kept={kept}
            placeholder="Words from the request"
          />
          <DataTable
            label="My requests"
            columns={columns}
            rows={shown}
            older={older}
            keyOf={({ id }) => id}
            linkTo={ownPathOf}
            card={(request) => {
              const { canWithdraw, canCancel } = ownActions(request)
              return (
                <RequestRowCard
                  request={request}
                  to={ownPathOf(request)}
                  title={titleOf(request)}
                  description={wordsOf(request)}
                  actions={
                    (canWithdraw || canCancel) && (
                      <OwnRequestActions request={request} />
                    )
                  }
                />
              )
            }}
            empty={
              lists?.mine.length === 0
                ? {
                    title: "No requests yet",
                    help: "Ask for leave, a change of your attendance, equipment, IT help and more.",
                    action: <NewRequestLink isSmall />,
                  }
                : {
                    title: "Nothing matches",
                    action: <ResetFilters onReset={kept.reset} />,
                  }
            }
          />
        </>
      )}
    </>
  )
}
