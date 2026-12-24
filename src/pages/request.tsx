import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { CheckIcon, XIcon } from "lucide-react"
import { Link, useParams } from "react-router"

import { BackgroundList } from "@/components/background-lists"
import { FormField } from "@/components/form-field"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { StatusBadge } from "@/components/status-badge"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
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
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { Refused, requestQuery, useAnswerRequest } from "@/lib/api"
import { formatDate, formatDay } from "@/lib/format"
import { backgroundLabels, suggestSectionLabels } from "@/lib/labels"
import { recordForms } from "@/lib/record-fields"
import { buttonTones, statuses } from "@/lib/status"
import type { RequestDetails } from "../../shared/requests"
import type { SuggestedValue } from "../../shared/suggestions"

export function RequestPage() {
  const { id = "" } = useParams()
  const { data: request, error, refetch } = useQuery(requestQuery(id))

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link to="/requests" />}>
              Requests
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>
              {request ? suggestSectionLabels[request.section] : "Request"}
            </BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : request ? (
        <RequestCard request={request} />
      ) : (
        <Skeleton className="h-64" aria-label="Loading" />
      )}
    </div>
  )
}

function problemWith(error: Error | null): string | null {
  if (!error) return null
  if (!(error instanceof Refused)) {
    return "Not saved. Check your connection, then try again."
  }
  if (error.code === "record_changed") {
    return "The record changed a moment ago. Check the values, then decide again."
  }
  return "Someone may have already answered this. Reload the page to see."
}

function RequestCard({ request }: { request: RequestDetails }) {
  const { employee, section, status, changes, decidedAt } = request
  const { mutate, error, isPending } = useAnswerRequest(request.id)
  const [isRefusing, setIsRefusing] = useState(false)
  const title = suggestSectionLabels[section]
  const fields =
    section === "background"
      ? Object.entries(backgroundLabels).map(([name, label]) => ({
          name,
          label,
          kind: "list",
        }))
      : recordForms[section].fields
  const recordChanged = changes.some((change) => change.now !== undefined)

  const show = (name: string, value: SuggestedValue) => {
    if (Array.isArray(value)) return <BackgroundList entries={value} />
    if (value === null) {
      return <span className="text-muted-foreground">Not added</span>
    }
    const isDate = fields.find((field) => field.name === name)?.kind === "date"
    return isDate ? formatDate(value) : value
  }

  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle>
          <Link to={`/employees/${employee.code}`} className="hover:underline">
            <PersonName name={employee.fullName} />
          </Link>
        </CardTitle>
        <CardDescription>
          {title}, sent {formatDay(request.sentAt)}
        </CardDescription>
        <CardAction>
          <StatusBadge status={status} />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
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
                    <dt className="text-xs text-destructive">
                      On the record now
                    </dt>
                    <dd>{show(change.field, change.now)}</dd>
                  </div>
                )}
              </dl>
            </li>
          ))}
        </ul>
        {recordChanged && (
          <p className="text-sm text-destructive">
            The record changed after this was sent. Approving replaces what is
            there now.
          </p>
        )}
        {decidedAt && (
          <div className="flex flex-col gap-1 text-sm">
            <span className="text-xs text-muted-foreground">
              {statuses[status].label} on {formatDay(decidedAt)} by
            </span>
            {request.decidedBy && <PersonName name={request.decidedBy} />}
            {request.reason && (
              <p className="break-words whitespace-pre-line">
                {request.reason}
              </p>
            )}
          </div>
        )}
      </CardContent>

      {(request.canDecide || (request.isMine && status === "pending")) && (
        <CardFooter className="flex-wrap justify-end gap-2">
          <p role="alert" className="text-sm text-destructive">
            {!isRefusing && problemWith(error)}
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
          ) : (
            <Button
              variant="outline"
              disabled={isPending}
              onClick={() => mutate({ type: "withdraw" })}
            >
              Withdraw request
            </Button>
          )}
        </CardFooter>
      )}

      <Dialog open={isRefusing} onOpenChange={setIsRefusing}>
        <DialogContent>
          <RefuseForm
            name={employee.fullName}
            requestId={request.id}
            close={() => setIsRefusing(false)}
          />
        </DialogContent>
      </Dialog>
    </Card>
  )
}

function RefuseForm({
  name,
  requestId,
  close,
}: {
  name: string
  requestId: string
  close: () => void
}) {
  const { mutate, error, isPending } = useAnswerRequest(requestId)
  const [reason, setReason] = useState("")

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (reason.trim() === "") return
    mutate({ type: "decide", approve: false, reason }, { onSuccess: close })
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
      <DialogHeader>
        <DialogTitle>Refuse this request</DialogTitle>
        <DialogDescription>{name} will see your reason.</DialogDescription>
      </DialogHeader>
      <FormField id="reason" label="Reason" problem={problemWith(error)}>
        <Textarea
          id="reason"
          placeholder="Such as: please send a clearer document"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={1000}
          required
        />
      </FormField>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={close}>
          Cancel
        </Button>
        <Button
          type="submit"
          className={buttonTones[statuses.refused.tone]}
          disabled={isPending || reason.trim() === ""}
        >
          Refuse
        </Button>
      </DialogFooter>
    </form>
  )
}
