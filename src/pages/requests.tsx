import { useQuery } from "@tanstack/react-query"

import { ListSkeleton, Loading } from "@/components/skeletons"
import { PageHeader } from "@/components/page-header"
import { ListCard } from "@/components/list-card"
import { LoadProblem } from "@/components/load-problem"
import { OwnRequestItem } from "@/components/request-item"
import { requestsQuery } from "@/lib/api"

/** What the signed-in person asked for. */
export function RequestsPage() {
  const { data: lists, error, refetch } = useQuery(requestsQuery)

  return (
    <>
      <PageHeader page="My requests" />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : lists ? (
        <ListCard
          title="Sent by you"
          empty="Ask for leave under My leave, or suggest a change on your own profile."
        >
          {lists.mine.map((request) => (
            <OwnRequestItem key={request.id} request={request} />
          ))}
        </ListCard>
      ) : (
        <Loading>
          <ListSkeleton title="Sent by you" />
        </Loading>
      )}
    </>
  )
}
