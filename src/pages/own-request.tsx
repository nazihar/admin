import { useQuery } from "@tanstack/react-query"
import { Navigate, useParams } from "react-router"

import { AttachedFilesCard } from "@/components/attached-files-card"
import { LoadProblem } from "@/components/load-problem"
import { Modal } from "@/components/modal"
import { OwnRequestActions } from "@/components/own-request-actions"
import { RequestInfo } from "@/components/request-info"
import { DetailsSkeleton, Loading } from "@/components/skeletons"
import { StatusBadge } from "@/components/status-badge"
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { requestQuery, requestsQuery } from "@/lib/api"
import { formatDay } from "@/lib/format"
import { ownActions, titleOf } from "@/lib/request-words"
import { requestStatus } from "@/lib/status"
import type { RequestDetails } from "../../shared/requests"

/** One of the person's own requests, over the list. */
export function OwnRequestPage() {
  const { id = "" } = useParams()
  const { data: request, error, refetch } = useQuery(requestQuery(id))
  const { data: lists } = useQuery(requestsQuery)
  const known = request ?? lists?.mine.find((one) => one.id === id)

  // Not every link knows whose request it opens, so nothing opens until then.
  if (request && !request.isMine) {
    return <Navigate to={`/approvals/${id}`} replace />
  }
  if (!known && !error) return null

  return (
    <Modal
      title={known ? titleOf(known) : "Request"}
      parent="/requests"
      isDetails
    >
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : request ? (
        <div className="flex flex-col gap-4">
          <OwnRequestCard request={request} />
          {request.kind === "leave" && (
            <AttachedFilesCard
              place="leave"
              id={request.id}
              about="Such as a sick note. Only HR and the person who is away can see these."
            />
          )}
        </div>
      ) : (
        <Loading>
          <DetailsSkeleton />
        </Loading>
      )}
    </Modal>
  )
}

function OwnRequestCard({ request }: { request: RequestDetails }) {
  const { canWithdraw, canCancel } = ownActions(request)
  const isEntered = request.kind !== "profile_change" && request.isEntered

  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle>
          {isEntered ? "Entered" : "Sent"} {formatDay(request.sentAt)}
        </CardTitle>
        <CardAction>
          <StatusBadge status={requestStatus(request)} />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <RequestInfo request={request} />
      </CardContent>
      {(canWithdraw || canCancel) && (
        <CardFooter className="flex-wrap justify-end gap-2">
          <OwnRequestActions request={request} />
        </CardFooter>
      )}
    </Card>
  )
}
