import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { PlusIcon } from "lucide-react"
import { Link } from "react-router"

import { ResetFilters } from "@/components/empty-state"
import { DataTable, type Column } from "@/components/data-table"
import { ListCount } from "@/components/list-count"
import { LoadProblem } from "@/components/load-problem"
import { OwnRequestActions } from "@/components/own-request-actions"
import { PageHeader } from "@/components/page-header"
import { RequestFilter } from "@/components/request-filter"
import { RequestRowCard } from "@/components/request-row-card"
import { StatusBadge } from "@/components/status-badge"
import { buttonVariants } from "@/components/ui/button"
import { requestsQuery } from "@/lib/api"
import { formatDay } from "@/lib/format"
import { ownActions, ownPathOf, titleOf, wordsOf } from "@/lib/request-words"
import { requestStatus } from "@/lib/status"
import { cn } from "@/lib/utils"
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
    cell: (request) => (
      // Above the link that covers the row. Under each other in a narrow table.
      <div className="relative z-10 flex w-fit flex-col gap-2 @4xl:flex-row">
        <OwnRequestActions request={request} />
      </div>
    ),
  },
]

/** What the signed-in person asked for. */
export function RequestsPage() {
  const { data: lists, error, refetch } = useQuery(requestsQuery)
  const [chosen, setChosen] = useState<string[]>([])
  const shown = lists?.mine.filter(
    (request) => chosen.length === 0 || chosen.includes(requestStatus(request))
  )

  return (
    <>
      <PageHeader
        page="My requests"
        about={
          !error && (
            <ListCount count={shown?.length} one="request" many="requests" />
          )
        }
        actions={
          <Link to="/requests/office/new" className={cn(buttonVariants())}>
            <PlusIcon />
            New request
          </Link>
        }
      />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : (
        <>
          <RequestFilter
            requests={lists?.mine ?? []}
            selected={chosen}
            onChange={setChosen}
          />
          <DataTable
            label="My requests"
            columns={columns}
            rows={shown}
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
                    help: "Ask for equipment, a repair, IT help or stationery. Leave is under My leave.",
                    action: (
                      <Link
                        to="/requests/office/new"
                        className={cn(
                          buttonVariants({ variant: "outline", size: "sm" })
                        )}
                      >
                        New request
                      </Link>
                    ),
                  }
                : {
                    title: "Nothing matches",
                    action: <ResetFilters onReset={() => setChosen([])} />,
                  }
            }
          />
        </>
      )}
    </>
  )
}
