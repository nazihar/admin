import { TriangleAlertIcon } from "lucide-react"

import { BackgroundList } from "@/components/background-lists"
import { PersonName } from "@/components/person"
import { StatusBadge } from "@/components/status-badge"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { describeDay, statusOf } from "@/lib/attendance-words"
import {
  formatDate,
  formatDay,
  formatDays,
  formatLeave,
  weekdays,
} from "@/lib/format"
import { fieldsOf, isRecordChanged } from "@/lib/request-words"
import { formatWorked } from "@/lib/shifts"
import { statuses } from "@/lib/status"
import type {
  CorrectionDetails,
  LeaveDetails,
  ProfileChangeDetails,
  RequestDetails,
} from "../../shared/requests"
import type { SuggestedValue } from "../../shared/suggestions"

/** What a request asks for, and who answered it. */
export function RequestInfo({ request }: { request: RequestDetails }) {
  const { status, decidedAt } = request
  const managerApproval =
    request.kind === "profile_change" ? null : request.managerApproval
  const isEntered = request.kind !== "profile_change" && request.isEntered
  const goesToHr = request.kind !== "profile_change" && request.goesToHr

  return (
    <>
      {request.kind === "leave" ? (
        <LeaveInfo {...request} />
      ) : request.kind === "attendance_correction" ? (
        <CorrectionInfo {...request} />
      ) : (
        <ChangeList {...request} />
      )}
      {isRecordChanged(request) && (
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
            <p className="break-words whitespace-pre-line">{request.reason}</p>
          )}
        </div>
      )}
    </>
  )
}

function ChangeList({ section, changes }: ProfileChangeDetails) {
  const fields = fieldsOf(section)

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
  correction,
}: CorrectionDetails) {
  const rows = [
    date === endsOn
      ? ["Day", `${weekdays[new Date(date).getUTCDay()]}, ${formatDate(date)}`]
      : ["Days", formatLeave({ startsOn: date, endsOn, halfDay: null })],
    [
      correction === "times" ? "Worked" : "Part of the day",
      startedAt && formatWorked(startedAt, endedAt),
    ],
    [
      "This day now",
      status === "pending" && day && (
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <StatusBadge status={statusOf(day)} />
          {describeDay(day)}
        </span>
      ),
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
