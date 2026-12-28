import { useEffect, useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { CheckIcon, LaptopIcon, SendIcon, XIcon } from "lucide-react"
import { Link, Navigate, Outlet, useParams } from "react-router"

import { ApproveDialog } from "@/components/approve-dialog"
import { AttachedFilesCard } from "@/components/attached-files-card"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { LoadProblem } from "@/components/load-problem"
import { Modal } from "@/components/modal"
import { OfficeSteps, ReopenButton } from "@/components/office-actions"
import { OwnRequestActions } from "@/components/own-request-actions"
import { PersonName } from "@/components/person"
import { RefuseDialog } from "@/components/refuse-dialog"
import { DetailsSkeleton, Loading } from "@/components/skeletons"
import { StatusBadge } from "@/components/status-badge"
import { WaitingButton } from "@/components/waiting-button"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Textarea } from "@/components/ui/textarea"
import {
  meQuery,
  officeRequestQuery,
  useAnswerRequest,
  useMoveOfficeRequest,
  useSeesEquipment,
} from "@/lib/api"
import { formatDay, formatMoment } from "@/lib/format"
import { answerProblem, ownActions, titleOf } from "@/lib/request-words"
import { buttonTones, requestStatus, statuses } from "@/lib/status"
import { cn } from "@/lib/utils"
import type { OfficeDetails, OfficeEvent } from "../../shared/office-requests"

const eventWords: Record<Exclude<OfficeEvent["kind"], "message">, string> = {
  approved: "Approved it",
  started: "Started on it",
  done: "Marked it as done",
  refused: "Refused it",
  reopened: "Opened it again",
  withdrawn: "Withdrew it",
}

/**
 * One request to IT, over the list it was opened from: the person's own ones,
 * the approvals of a manager, or everything that comes to IT.
 */
export function OfficeRequestPage({
  parent,
}: {
  parent: "/requests" | "/approvals" | "/office-requests"
}) {
  const { id = "" } = useParams()
  const { data: me } = useQuery(meQuery)
  const { data: request, error, refetch } = useQuery(officeRequestQuery(id))
  const { mutate } = useMoveOfficeRequest(id)
  const isNews = request !== undefined && request.isMine && request.hasNews

  // Whoever opens it has seen it, so the bell stops counting it.
  useEffect(() => {
    if (isNews) mutate({ type: "seen" })
  }, [isNews, mutate])

  // Someone may have sent the link of their own request to IT.
  if (parent === "/requests" && request && !request.isMine && me) {
    const to = me.handlesOffice ? "/office-requests" : "/approvals/office"
    return <Navigate to={`${to}/${id}`} replace />
  }

  return (
    <Modal
      title={request ? titleOf(request) : "Request"}
      parent={parent}
      isDetails
    >
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : request ? (
        // Without this, a low drawer would squeeze the cards.
        <div className="flex flex-col gap-4">
          <RequestCard request={request} />
          <AttachedFilesCard place="office" id={request.id} />
          <Updates request={request} />
        </div>
      ) : (
        <Loading>
          <DetailsSkeleton />
        </Loading>
      )}
      <Outlet />
    </Modal>
  )
}

function RequestCard({ request }: { request: OfficeDetails }) {
  const { employee, isMine, canApprove, canHandle, canGive, status } = request
  const { mutate, error, isPending, reset } = useAnswerRequest(request)
  const [isApproving, setIsApproving] = useState(false)
  const [isRefusing, setIsRefusing] = useState(false)
  const canAnswer = canApprove || canHandle
  const { canWithdraw } = ownActions(request)

  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle>
          {isMine ? (
            `Sent ${formatDay(request.sentAt)}`
          ) : (
            <Link
              to={`/employees/${employee.code}`}
              className="hover:underline"
            >
              <PersonName name={employee.fullName} code={employee.code} />
            </Link>
          )}
        </CardTitle>
        {!isMine && (
          <CardDescription>Sent {formatDay(request.sentAt)}</CardDescription>
        )}
        <CardAction>
          <StatusBadge status={requestStatus(request)} />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        <div className="font-medium break-words">{request.subject}</div>
        {request.details && (
          <p className="break-words whitespace-pre-line">{request.details}</p>
        )}
        <Thing label="Equipment" thing={request.equipment} />
        <Thing label="Given" thing={request.givenEquipment} />
        {request.skippedManager && (
          <p className="text-muted-foreground">
            No manager could approve this, so it went straight to IT.
          </p>
        )}
        {canHandle && isMine && request.officeKind === "equipment" && (
          <p className="text-muted-foreground">
            Someone else in IT or HR has to give you the equipment.
          </p>
        )}
      </CardContent>

      {(canAnswer || (isMine && (canWithdraw || status === "done"))) && (
        <CardFooter className="flex-wrap justify-end gap-2">
          {isMine && canWithdraw && <OwnRequestActions request={request} />}
          {isMine && status === "done" && <ReopenButton request={request} />}
          {canAnswer && (
            <Button
              className={buttonTones[statuses.refused.tone]}
              onClick={() => setIsRefusing(true)}
            >
              <XIcon />
              Refuse
            </Button>
          )}
          {canGive && (
            <Link
              to={`/office-requests/${request.id}/give`}
              className={cn(buttonVariants(), buttonTones[statuses.given.tone])}
            >
              <LaptopIcon />
              Give equipment
            </Link>
          )}
          {canHandle && <OfficeSteps request={request} />}
          {canApprove && (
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
          )}
        </CardFooter>
      )}

      <ApproveDialog
        requests={[request]}
        isOpen={isApproving}
        onOpenChange={setIsApproving}
        onApprove={() =>
          mutate(
            { type: "decide", approve: true, evenIfRecordChanged: false },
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

function Thing({
  label,
  thing,
}: {
  label: string
  thing: OfficeDetails["equipment"]
}) {
  const canOpen = useSeesEquipment()
  if (!thing) return null
  const words = [thing.name, thing.tag].filter(Boolean).join(", ")

  return (
    <dl className="min-w-0 break-words">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd>
        {canOpen ? (
          <Link to={`/equipment/${thing.id}`} className="underline">
            {words}
          </Link>
        ) : (
          words
        )}
      </dd>
    </dl>
  )
}

/** What happened so far, and what people wrote to each other. */
function Updates({ request }: { request: OfficeDetails }) {
  const { events, canWrite } = request
  if (events.length === 0 && !canWrite) return null

  return (
    <Card role="group" aria-label="Updates and messages">
      <CardHeader className="border-b">
        <CardTitle>Updates and messages</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        {events.length > 0 && (
          <ol className="flex flex-col gap-4">
            {events.map(({ id, kind, at, by, message }) => (
              <li key={id} className="flex min-w-0 flex-col gap-1">
                <PersonName {...by} />
                <span className="text-xs text-muted-foreground">
                  {kind !== "message" && `${eventWords[kind]}, `}
                  {formatMoment(at)}
                </span>
                {message && (
                  <p className="break-words whitespace-pre-line">{message}</p>
                )}
              </li>
            ))}
          </ol>
        )}
        {canWrite && <MessageForm id={request.id} />}
      </CardContent>
    </Card>
  )
}

function MessageForm({ id }: { id: string }) {
  const { mutate, error, isPending } = useMoveOfficeRequest(id)
  const [message, setMessage] = useState("")

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    mutate({ type: "messages", message }, { onSuccess: () => setMessage("") })
  }

  return (
    <Form className="flex flex-col gap-2" onSubmit={handleSubmit}>
      <FormField id="message" label="Message" problem={answerProblem(error)}>
        <Textarea
          id="message"
          placeholder="Write a question or an answer"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          maxLength={1000}
          required
        />
      </FormField>
      <WaitingButton
        waiting="Sending…"
        type="submit"
        variant="outline"
        className="self-end"
        isWaiting={isPending}
      >
        <SendIcon />
        Send
      </WaitingButton>
    </Form>
  )
}
