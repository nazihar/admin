import { useQuery } from "@tanstack/react-query"

import { ListCard } from "@/components/list-card"
import { LoadProblem } from "@/components/load-problem"
import { RequestItem } from "@/components/request-item"
import { Skeleton } from "@/components/ui/skeleton"
import { meQuery, requestsQuery } from "@/lib/api"

export function RequestsPage() {
  const { data: lists, error, refetch } = useQuery(requestsQuery)
  const { data: me } = useQuery(meQuery)

  if (error) return <LoadProblem error={error} retry={refetch} />
  if (!lists || !me) {
    return <Skeleton className="h-64 max-w-3xl" aria-label="Loading" />
  }

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      {lists.decides && (
        <ListCard title="Waiting for you" empty="Nothing is waiting for you.">
          {lists.toDecide.map((request) => (
            <RequestItem key={request.id} request={request} />
          ))}
        </ListCard>
      )}
      {lists.waitingForOthers.length > 0 && (
        <ListCard title="Waiting for someone else" empty="">
          {lists.waitingForOthers.map((request) => (
            <RequestItem key={request.id} request={request} />
          ))}
        </ListCard>
      )}
      {me.employee && (
        <ListCard
          title="Your requests"
          empty="Ask for leave under Leave, or suggest a change on your own profile."
        >
          {lists.mine.map((request) => (
            <RequestItem key={request.id} request={request} />
          ))}
        </ListCard>
      )}
      {lists.decides && (
        <ListCard title="Decided" empty="Decided requests will appear here.">
          {lists.decided.map((request) => (
            <RequestItem key={request.id} request={request} />
          ))}
        </ListCard>
      )}
    </div>
  )
}
