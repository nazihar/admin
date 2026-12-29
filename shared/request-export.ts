import type { RequestSummary } from "./requests"
import type { UserName } from "./users"

type Answer = { by: UserName; at: string }

/** A request with whoever answered it, without its notes and reasons. */
export type ExportedRequest<Request extends RequestSummary = RequestSummary> = {
  request: Request
  /** Empty when no manager had to approve it. */
  managerApproval: Answer | null
  /** Who approved, finished or refused it in the end. */
  answer: Answer | null
}
