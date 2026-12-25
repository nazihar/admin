import { Refused } from "@/lib/api"
import { formatDate, formatDay, formatDays, formatLeave } from "@/lib/format"
import { correctionLabels, suggestSectionLabels } from "@/lib/labels"
import { formatClock } from "@/lib/shifts"
import type { RequestSummary } from "../../shared/requests"

/** Such as "Casual leave" or "Work from home". */
export function titleOf(request: RequestSummary): string {
  switch (request.kind) {
    case "leave":
      return request.typeName
    case "attendance_correction":
      return correctionLabels[request.correction]
    case "profile_change":
      return suggestSectionLabels[request.section]
  }
}

/** What the request asks for, as far as one line can say it. */
export function detailsOf(request: RequestSummary): string {
  switch (request.kind) {
    case "leave":
      return `${formatLeave(request)} (${formatDays(request.days)})`
    case "attendance_correction": {
      const { date, endsOn, startedAt, endedAt } = request
      return startedAt && endedAt
        ? `${formatDate(date)}, ${formatClock(startedAt)} to ${formatClock(endedAt)}`
        : formatLeave({ startsOn: date, endsOn, halfDay: null })
    }
    case "profile_change":
      return `sent ${formatDay(request.sentAt)}`
  }
}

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
