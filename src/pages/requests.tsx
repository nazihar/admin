import type { ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"

import { LoadProblem } from "@/components/load-problem"
import { RequestItem } from "@/components/request-item"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ItemGroup } from "@/components/ui/item"
import { Skeleton } from "@/components/ui/skeleton"
import { meQuery, requestsQuery } from "@/lib/api"
import type { RequestSummary } from "../../shared/requests"

function RequestList({
  title,
  empty,
  requests,
}: {
  title: string
  empty: ReactNode
  requests: RequestSummary[]
}) {
  return (
    <Card role="group" aria-label={title}>
      <CardHeader className="border-b">
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {requests.length === 0 ? (
          <p className="text-sm text-muted-foreground">{empty}</p>
        ) : (
          <ItemGroup className="gap-2">
            {requests.map((request) => (
              <RequestItem key={request.id} request={request} />
            ))}
          </ItemGroup>
        )}
      </CardContent>
    </Card>
  )
}

export function RequestsPage() {
  const { data: lists, error, refetch } = useQuery(requestsQuery)
  const { data: me } = useQuery(meQuery)

  if (error) return <LoadProblem error={error} retry={refetch} />
  if (!lists || !me) {
    return <Skeleton className="h-64 max-w-3xl" aria-label="Loading" />
  }

  const decides = me.roles.length > 0
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      {decides && (
        <RequestList
          title="Waiting for you"
          empty="Nothing is waiting for you."
          requests={lists.toDecide}
        />
      )}
      {me.employee && (
        <RequestList
          title="Your requests"
          empty="To ask for a change, open your profile and choose Suggest a change."
          requests={lists.mine}
        />
      )}
      {decides && (
        <RequestList
          title="Decided"
          empty="Decided requests will appear here."
          requests={lists.decided}
        />
      )}
    </div>
  )
}
