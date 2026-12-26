import { useQuery } from "@tanstack/react-query"

import { ListSkeleton, Loading } from "@/components/skeletons"
import { CardColumns } from "@/components/card-columns"
import { PageHeader } from "@/components/page-header"
import { ListCard } from "@/components/list-card"
import { LoadProblem } from "@/components/load-problem"
import { RequestItem } from "@/components/request-item"
import { WaitingRequests } from "@/components/waiting-requests"
import { Refused, requestsQuery } from "@/lib/api"
import type { RequestLists } from "../../shared/requests"

/** Other people's requests, for whoever answers them. */
export function ApprovalsPage() {
  const { data: lists, error, refetch } = useQuery(requestsQuery)
  const problem =
    error ??
    (lists && !lists.decides ? new Refused({ error: "not_allowed" }) : null)

  return (
    <>
      <PageHeader page="Approvals" />
      {problem ? (
        <LoadProblem error={problem} retry={refetch} />
      ) : lists ? (
        <Lists lists={lists} />
      ) : (
        <Loading className="grid items-start gap-4 @2xl:grid-cols-2">
          <ListSkeleton title="Waiting for you" withAvatar />
          <ListSkeleton title="Decided" withAvatar />
        </Loading>
      )}
    </>
  )
}

function Lists({ lists }: { lists: RequestLists }) {
  return (
    <CardColumns>
      <div className="flex min-w-0 flex-col gap-4">
        <WaitingRequests requests={lists.toDecide} />
        {lists.waitingForOthers.length > 0 && (
          <ListCard title="Waiting for someone else" empty="">
            {lists.waitingForOthers.map((request) => (
              <RequestItem key={request.id} request={request} />
            ))}
          </ListCard>
        )}
      </div>
      <ListCard title="Decided" empty="Decided requests will appear here.">
        {lists.decided.map((request) => (
          <RequestItem key={request.id} request={request} />
        ))}
      </ListCard>
    </CardColumns>
  )
}
