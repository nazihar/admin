import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { CheckIcon, XIcon } from "lucide-react"
import { Link, useParams, Navigate } from "react-router"

import { DetailsSkeleton, Loading } from "@/components/skeletons"
import { ApproveDialog } from "@/components/approve-dialog"
import { Modal } from "@/components/modal"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { AttachedFilesCard } from "@/components/attached-files-card"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { CancelLeaveDialog } from "@/components/request-questions"
import { RequestInfo } from "@/components/request-info"
import { RefuseDialog } from "@/components/refuse-dialog"
import { StatusBadge } from "@/components/status-badge"
import { WaitingButton } from "@/components/waiting-button"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import {
  Refused,
  requestQuery,
  requestsQuery,
  useAnswerRequest,
} from "@/lib/api"
import { formatDay } from "@/lib/format"
import { readText } from "@/lib/record-form"
import { answerProblem, isRecordChanged, titleOf } from "@/lib/request-words"
import { buttonTones, requestStatus, statuses } from "@/lib/status"
import { addDays } from "../../shared/leave-days"
import { officeToday } from "../../shared/today"
import type { LeaveDetails, RequestDetails } from "../../shared/requests"

/** Someone else's request, over the list, for whoever answers it. */
export function ApprovalPage() {
  const { id = "" } = useParams()
  const { data: request, error, refetch } = useQuery(requestQuery(id))

  const { data: lists } = useQuery(requestsQuery)
  const known =
    request ??
    [
      ...(lists?.toDecide ?? []),
      ...(lists?.waitingForOthers ?? []),
      ...(lists?.decided ?? []),
    ].find((one) => one.id === id)

  // Not every link knows whose request it opens, so nothing opens until then.
  if (request?.isMine) return <Navigate to={`/requests/${id}`} replace />

  if (!known && !error) return null

  return (
    <Modal
      title={known ? titleOf(known) : "Request"}
      parent="/approvals"
      isDetails
    >
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : request ? (
        <div className="flex flex-col gap-4">
          <RequestCard request={request} />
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

function RequestCard({ request }: { request: RequestDetails }) {
  const { employee } = request
  const { mutate, error, isPending, reset } = useAnswerRequest(request)
  const [isApproving, setIsApproving] = useState(false)
  const [isRefusing, setIsRefusing] = useState(false)
  const [isCancelling, setIsCancelling] = useState(false)
  const [isShortening, setIsShortening] = useState(false)
  const isEntered = request.kind !== "profile_change" && request.isEntered
  const canCancel = request.kind === "leave" && request.canCancel
  const canShorten = request.kind === "leave" && request.canShorten

  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle>
          <Link to={`/employees/${employee.code}`} className="hover:underline">
            <PersonName name={employee.fullName} code={employee.code} />
          </Link>
        </CardTitle>
        <CardDescription>
          {isEntered ? "Entered" : "Sent"} {formatDay(request.sentAt)}
        </CardDescription>
        <CardAction>
          <StatusBadge status={requestStatus(request)} />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <RequestInfo request={request} />
      </CardContent>

      {(request.canDecide || canCancel) && (
        <CardFooter className="flex-wrap justify-end gap-2">
          {request.canDecide ? (
            <>
              <Button
                className={buttonTones[statuses.refused.tone]}
                onClick={() => setIsRefusing(true)}
              >
                <XIcon />
                Refuse
              </Button>
              <Button
                className={buttonTones[statuses.approved.tone]}
                onClick={() => {
                  reset()
                  setIsApproving(true)
                }}
              >
                <CheckIcon />
                Approve
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={() => setIsCancelling(true)}>
                Cancel this leave
              </Button>
              {canShorten && (
                <Button variant="outline" onClick={() => setIsShortening(true)}>
                  Came back early
                </Button>
              )}
            </>
          )}
        </CardFooter>
      )}

      <CancelLeaveDialog
        request={request}
        isOpen={isCancelling}
        onOpenChange={setIsCancelling}
      />

      {request.kind === "leave" && (
        <Dialog open={isShortening} onOpenChange={setIsShortening}>
          <DialogContent>
            <ShortenForm leave={request} close={() => setIsShortening(false)} />
          </DialogContent>
        </Dialog>
      )}

      <ApproveDialog
        requests={[request]}
        isOpen={isApproving}
        onOpenChange={setIsApproving}
        onApprove={() =>
          mutate(
            {
              type: "decide",
              approve: true,
              evenIfRecordChanged: isRecordChanged(request),
            },
            { onSuccess: () => setIsApproving(false) }
          )
        }
        isPending={isPending}
        error={error}
      />

      <RefuseDialog
        request={request}
        isOpen={isRefusing}
        onOpenChange={setIsRefusing}
      />
    </Card>
  )
}

function ShortenForm({
  leave,
  close,
}: {
  leave: LeaveDetails
  close: () => void
}) {
  const { mutate, error, isPending, reset } = useAnswerRequest(leave)
  const latest = addDays(leave.endsOn, -1)
  const yesterday = addDays(officeToday(), -1)
  const [, likely] = [leave.startsOn, yesterday].sort()
  const isDaysOff = error instanceof Refused && error.code === "no_working_days"

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const endsOn = readText(new FormData(event.currentTarget), "endsOn")
    mutate({ type: "shorten", endsOn }, { onSuccess: close })
  }

  return (
    <Form
      className="flex flex-col gap-4"
      onSubmit={handleSubmit}
      onChange={() => {
        if (error) reset()
      }}
    >
      <DialogHeader>
        <DialogTitle>Shorten this leave</DialogTitle>
        <DialogDescription>
          The days after it go back to the balance. The person and their manager
          get an email.
        </DialogDescription>
      </DialogHeader>
      <FormField
        id="endsOn"
        label="Last day of leave"
        problem={
          isDaysOff
            ? "No working days would be left. Cancel the leave instead."
            : answerProblem(error)
        }
      >
        <Input
          id="endsOn"
          name="endsOn"
          type="date"
          min={leave.startsOn}
          max={latest}
          defaultValue={likely < latest ? likely : latest}
          required
        />
      </FormField>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={close}>
          Keep it
        </Button>
        <WaitingButton type="submit" isWaiting={isPending}>
          Shorten leave
        </WaitingButton>
      </DialogFooter>
    </Form>
  )
}
