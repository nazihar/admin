import { Refused } from "@/lib/api"
import { formatDate, formatDay, formatDays, formatLeave } from "@/lib/format"
import {
  backgroundLabels,
  correctionLabels,
  officeKindLabels,
  suggestSectionLabels,
} from "@/lib/labels"
import { recordForms } from "@/lib/record-fields"
import { formatClock } from "@/lib/shifts"
import { isOpen } from "../../shared/office-requests"
import type {
  ProfileChangeSummary,
  RequestDetails,
  RequestSummary,
} from "../../shared/requests"
import { officeToday } from "../../shared/today"

/** Such as "Casual leave" or "Work from home". */
export function titleOf(request: RequestSummary): string {
  switch (request.kind) {
    case "leave":
      return request.typeName
    case "attendance_correction":
      return correctionLabels[request.correction]
    case "profile_change":
      return suggestSectionLabels[request.section]
    case "office":
      return officeKindLabels[request.officeKind]
  }
}

/** What the request asks for, as far as one line can say it. */
export function detailsOf(request: RequestSummary): string {
  switch (request.kind) {
    case "leave":
      // The number stays on the same line as its unit.
      return `${formatLeave(request)} (${formatDays(request.days).replace(" ", "\u00a0")})`
    case "attendance_correction": {
      const { date, endsOn, startedAt, endedAt } = request
      return startedAt && endedAt
        ? `${formatDate(date)}, ${formatClock(startedAt)} to ${formatClock(endedAt)}`
        : formatLeave({ startsOn: date, endsOn, halfDay: null })
    }
    case "profile_change":
      return `sent ${formatDay(request.sentAt)}`
    case "office":
      return request.subject
  }
}

/** The same on a line of its own. */
export function detailsLineOf(request: RequestSummary): string {
  const details = detailsOf(request)
  return details[0].toUpperCase() + details.slice(1)
}

/** The fields that a section can change, in the order of its form. */
export const fieldsOf = (
  section: ProfileChangeSummary["section"]
): { name: string; label: string; kind: string }[] =>
  section === "background"
    ? Object.entries(backgroundLabels).map(([name, label]) => ({
        name,
        label,
        kind: "list",
      }))
    : recordForms[section].fields

/** Like detailsOf, but it names the fields that a change is about. */
export function wordsOf(request: RequestSummary): string {
  if (request.kind !== "profile_change") return detailsOf(request)
  return fieldsOf(request.section)
    .filter(({ name }) => request.fields.includes(name))
    .map(({ label }) => label)
    .join(", ")
}

/** Where the person who sent it opens it. */
export const ownPathOf = ({ id, kind }: RequestSummary) =>
  kind === "office" ? `/requests/office/${id}` : `/requests/${id}`

/** Where whoever approves it opens it. */
export const approvalPathOf = ({ id, kind }: RequestSummary) =>
  kind === "office" ? `/approvals/office/${id}` : `/approvals/${id}`

/** What people can do with their own request. The server has the last word. */
export const ownActions = (request: RequestSummary) => ({
  canWithdraw:
    request.kind === "office"
      ? isOpen(request.status)
      : request.status === "pending",
  // From the first day on, only HR can call leave off.
  canCancel:
    request.kind === "leave" &&
    request.status === "approved" &&
    request.startsOn > officeToday(),
})

/** Whether approving would replace values that are newer than the request. */
export const isRecordChanged = (request: RequestDetails): boolean =>
  request.kind === "profile_change" &&
  request.changes.some((change) => change.now !== undefined)

/** Why an answer to a request wasn't saved. */
export function answerProblem(error: Error | null): string | null {
  if (!error) return null
  if (!(error instanceof Refused)) {
    return "Not saved. Check your connection, then try again."
  }
  if (error.code === "record_changed") {
    return "The record changed a moment ago. Check the values, then decide again."
  }
  if (error.code === "not_enough_days") {
    return "There are not enough days left for this. HR can correct the balance."
  }
  return "Someone may have already answered this. Reload the page to see."
}
