import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { CheckIcon, TriangleAlertIcon, XIcon } from "lucide-react"
import { Link, useParams, Navigate } from "react-router"

import { DetailsSkeleton, Loading } from "@/components/skeletons"
import { PageHeader } from "@/components/page-header"
import { BackgroundList } from "@/components/background-lists"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { RefuseDialog } from "@/components/refuse-dialog"
import { StatusBadge } from "@/components/status-badge"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Card,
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
import { Refused, requestQuery, useAnswerRequest } from "@/lib/api"
import { describeDay, statusOf } from "@/lib/attendance-words"
import {
  formatDate,
  formatDay,
  formatDays,
  formatLeave,
  weekdays,
} from "@/lib/format"
import { backgroundLabels } from "@/lib/labels"
import { recordForms } from "@/lib/record-fields"
import { readText } from "@/lib/record-form"
import { answerProblem, titleOf } from "@/lib/request-words"
import { formatClock } from "@/lib/shifts"
import { buttonTones, requestStatus, statuses } from "@/lib/status"
import { cn } from "@/lib/utils"
import { addDays } from "../../shared/leave-days"
import { officeToday } from "../../shared/today"
import type {
  CorrectionDetails,
  LeaveDetails,
  ProfileChangeDetails,
  RequestDetails,
} from "../../shared/requests"
import type { SuggestedValue } from "../../shared/suggestions"

/** A request, among the person's own ones or among those they answer. */
export function RequestPage({ isApproval = false }: { isApproval?: boolean }) {
  const { id = "" } = useParams()
  const { data: request, error, refetch } = useQuery(requestQuery(id))

  // Not every link knows whose request it opens.
  if (request && request.isMine === isApproval) {
    const place = isApproval ? "/requests" : "/approvals"
    return <Navigate to={`${place}/${id}`} replace />
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        parents={[
          isApproval
            ? { to: "/approvals", label: "Approvals" }
            : { to: "/requests", label: "My requests" },
        ]}
        page={request ? titleOf(request) : "Request"}
        badge={request && <StatusBadge status={requestStatus(request)} />}
        isLoading={!request && !error}
      />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : request ? (
        <RequestCard request={request} />
      ) : (
        <Loading>
          <DetailsSkeleton />
        </Loading>
      )}
    </div>
  )
}

function ChangeList({ section, changes }: ProfileChangeDetails) {
  const fields =
    section === "background"
      ? Object.entries(backgroundLabels).map(([name, label]) => ({
          name,
          label,
          kind: "list",
        }))
      : recordForms[section].fields

  const show = (name: string, value: SuggestedValue) => {
    if (Array.isArray(value)) return <BackgroundList entries={value} />
    if (value === null) {
      return <span className="text-muted-foreground">Not added</span>
    }
    const isDate = fields.find((field) => field.name === name)?.kind === "date"
    return isDate ? formatDate(value) : value
  }

  return (
    <ul className="flex flex-col gap-4 text-sm">
      {changes.map((change) => (
        <li key={change.field} className="flex flex-col gap-1">
          <span className="font-medium">
            {fields.find(({ name }) => name === change.field)?.label ??
              change.field}
          </span>
          <dl className="grid gap-2 sm:grid-cols-2">
            <div className="min-w-0 break-words">
              <dt className="text-xs text-muted-foreground">Before</dt>
              <dd>{show(change.field, change.before)}</dd>
            </div>
            <div className="min-w-0 break-words">
              <dt className="text-xs text-muted-foreground">Asked for</dt>
              <dd>{show(change.field, change.after)}</dd>
            </div>
            {change.now !== undefined && (
              <div className="min-w-0 break-words">
                <dt className="text-xs text-destructive">On the record now</dt>
                <dd>{show(change.field, change.now)}</dd>
              </div>
            )}
          </dl>
        </li>
      ))}
    </ul>
  )
}

function LeaveInfo({
  days,
  left,
  note,
  status,
  dueOn,
  alsoAway,
  ...dates
}: LeaveDetails) {
  const rows = [
    ["Dates", formatLeave(dates)],
    ["Uses", formatDays(days)],
    ["Days left now", left !== null && formatDays(left)],
    ["Answer by", status === "pending" && formatDate(dueOn)],
    ["Note", note],
  ]
  return (
    <dl className="grid gap-4 text-sm sm:grid-cols-2">
      {rows.map(
        ([label, value]) =>
          value && (
            <div key={String(label)} className="min-w-0 break-words">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd>{value}</dd>
            </div>
          )
      )}
      {alsoAway && alsoAway.length > 0 && (
        <div className="min-w-0 sm:col-span-2">
          <dt className="text-xs text-muted-foreground">
            Also away on these days
          </dt>
          <dd className="mt-1 flex flex-wrap gap-x-4 gap-y-2">
            {alsoAway.map(({ code, fullName }) => (
              <PersonName key={code} name={fullName} code={code} />
            ))}
          </dd>
        </div>
      )}
    </dl>
  )
}

function CorrectionInfo({
  date,
  endsOn,
  startedAt,
  endedAt,
  note,
  day,
  status,
  dueOn,
}: CorrectionDetails) {
  const rows = [
    date === endsOn
      ? ["Day", `${weekdays[new Date(date).getUTCDay()]}, ${formatDate(date)}`]
      : ["Days", formatLeave({ startsOn: date, endsOn, halfDay: null })],
    [
      "Worked",
      startedAt &&
        endedAt &&
        `${formatClock(startedAt)} to ${formatClock(endedAt)}`,
    ],
    [
      "This day now",
      status === "pending" &&
        day &&
        `${statuses[statusOf(day)].label}. ${describeDay(day)}`,
    ],
    ["Answer by", status === "pending" && formatDate(dueOn)],
    ["Reason given", note],
  ]
  return (
    <dl className="grid gap-4 text-sm sm:grid-cols-2">
      {rows.map(
        ([label, value]) =>
          value && (
            <div key={String(label)} className="min-w-0 break-words">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd>{value}</dd>
            </div>
          )
      )}
    </dl>
  )
}

function RequestCard({ request }: { request: RequestDetails }) {
  const { employee, status, decidedAt } = request
  const { mutate, error, isPending } = useAnswerRequest(request.id)
  const [isRefusing, setIsRefusing] = useState(false)
  const [isCancelling, setIsCancelling] = useState(false)
  const [isShortening, setIsShortening] = useState(false)
  const recordChanged =
    request.kind === "profile_change" &&
    request.changes.some((change) => change.now !== undefined)
  const managerApproval =
    request.kind === "profile_change" ? null : request.managerApproval
  const isEntered = request.kind !== "profile_change" && request.isEntered
  const goesToHr = request.kind !== "profile_change" && request.goesToHr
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
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {request.kind === "leave" ? (
          <LeaveInfo {...request} />
        ) : request.kind === "attendance_correction" ? (
          <CorrectionInfo {...request} />
        ) : (
          <ChangeList {...request} />
        )}
        {recordChanged && (
          <p className="text-sm text-destructive">
            The record changed after this was sent. Approving replaces what is
            there now.
          </p>
        )}
        {managerApproval && (
          <div className="flex flex-col gap-1 text-sm">
            <span className="text-xs text-muted-foreground">
              Approved by the manager on {formatDay(managerApproval.at)}
            </span>
            <PersonName {...managerApproval.by} />
          </div>
        )}
        {request.nobodyCanAnswer && (
          <Alert variant="destructive">
            <TriangleAlertIcon />
            <AlertTitle>Nobody can answer this now</AlertTitle>
            <AlertDescription>
              Someone else needs the HR role. An admin can give it under Users.
            </AlertDescription>
          </Alert>
        )}
        {goesToHr && (
          <p className="text-sm text-muted-foreground">
            If you approve, it goes to HR for the final answer.
          </p>
        )}
        {decidedAt && (
          <div className="flex flex-col gap-1 text-sm">
            <span className="text-xs text-muted-foreground">
              {isEntered
                ? "Entered"
                : statuses[status === "cancelled" ? "approved" : status]
                    .label}{" "}
              on {formatDay(decidedAt)} by
            </span>
            {request.decidedBy && <PersonName {...request.decidedBy} />}
            {request.reason && (
              <p className="break-words whitespace-pre-line">
                {request.reason}
              </p>
            )}
          </div>
        )}
      </CardContent>

      {(request.canDecide ||
        canCancel ||
        (request.isMine && status === "pending")) && (
        <CardFooter className="flex-wrap justify-end gap-2">
          <p role="alert" className="text-sm text-destructive">
            {!isRefusing && !isCancelling && answerProblem(error)}
          </p>
          {request.canDecide ? (
            <>
              <Button
                className={buttonTones[statuses.refused.tone]}
                disabled={isPending}
                onClick={() => setIsRefusing(true)}
              >
                <XIcon />
                Refuse
              </Button>
              <Button
                className={buttonTones[statuses.approved.tone]}
                disabled={isPending}
                onClick={() =>
                  mutate({
                    type: "decide",
                    approve: true,
                    evenIfRecordChanged: recordChanged,
                  })
                }
              >
                <CheckIcon />
                Approve
              </Button>
            </>
          ) : canCancel ? (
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
          ) : (
            <>
              <Button
                variant="outline"
                disabled={isPending}
                onClick={() => mutate({ type: "withdraw" })}
              >
                Withdraw request
              </Button>
              {request.kind === "profile_change" && (
                <Link
                  to={`/employees/${employee.code}/edit/${request.section}`}
                  className={cn(buttonVariants({ variant: "outline" }))}
                >
                  Change it
                </Link>
              )}
            </>
          )}
        </CardFooter>
      )}

      <Dialog open={isCancelling} onOpenChange={setIsCancelling}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel this leave?</DialogTitle>
            <DialogDescription>
              The days go back to the balance. To take the leave after all, it
              has to be requested again.
            </DialogDescription>
          </DialogHeader>
          <p role="alert" className="text-sm text-destructive">
            {answerProblem(error)}
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsCancelling(false)}>
              Keep it
            </Button>
            <Button
              className={buttonTones[statuses.cancelled.tone]}
              disabled={isPending}
              onClick={() =>
                mutate(
                  { type: "cancel" },
                  { onSuccess: () => setIsCancelling(false) }
                )
              }
            >
              Cancel leave
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {request.kind === "leave" && (
        <Dialog open={isShortening} onOpenChange={setIsShortening}>
          <DialogContent>
            <ShortenForm leave={request} close={() => setIsShortening(false)} />
          </DialogContent>
        </Dialog>
      )}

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
  const { mutate, error, isPending, reset } = useAnswerRequest(leave.id)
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
        <Button type="submit" disabled={isPending}>
          Shorten leave
        </Button>
      </DialogFooter>
    </Form>
  )
}
