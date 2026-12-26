import { useQuery } from "@tanstack/react-query"

import { ListSkeleton, Loading } from "@/components/skeletons"
import { CardColumns } from "@/components/card-columns"
import { Breadcrumbs } from "@/components/breadcrumbs"
import { ListCard } from "@/components/list-card"
import { LoadProblem } from "@/components/load-problem"
import { OwnRequestItem, RequestItem } from "@/components/request-item"
import { WaitingRequests } from "@/components/waiting-requests"
import { meQuery, requestsQuery } from "@/lib/api"
import type { RequestLists } from "../../shared/requests"

export function RequestsPage() {
  const { data: lists, error, refetch } = useQuery(requestsQuery)
  const { data: me } = useQuery(meQuery)

  return (
    <>
      <Breadcrumbs page="Requests" />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : lists && me ? (
        <Lists lists={lists} hasRecord={me.employee !== null} />
      ) : (
        <Loading>
          <ListSkeleton title="Your requests" />
        </Loading>
      )}
    </>
  )
}

function Lists({
  lists,
  hasRecord,
}: {
  lists: RequestLists
  hasRecord: boolean
}) {
  const mine = hasRecord && (
    <ListCard
      title="Your requests"
      empty="Ask for leave under Leave, or suggest a change on your own profile."
    >
      {lists.mine.map((request) => (
        <OwnRequestItem key={request.id} request={request} />
      ))}
    </ListCard>
  )
  if (!lists.decides) return mine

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
        {mine}
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <ListCard title="Decided" empty="Decided requests will appear here.">
          {lists.decided.map((request) => (
            <RequestItem key={request.id} request={request} />
          ))}
        </ListCard>
      </div>
    </CardColumns>
  )
}
