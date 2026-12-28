import { Refused } from "@/lib/api"
import type { RefusalCode } from "../../shared/refusals"

const wordsFor: Partial<Record<RefusalCode, string>> = {
  record_changed:
    "Not saved. This was changed somewhere else meanwhile. Reload the page to see it.",
  already_pending:
    "A request for this section is already waiting. Withdraw it first.",
  not_enough_days:
    "Not saved. There aren't enough days left for this. Choose fewer days, or another type such as leave without pay.",
  already_away: "Not saved. There is already leave or a request on these days.",
  already_added: "Not saved. This file is already in the list.",
  too_many_files:
    "Not saved. There are too many files here. Remove one that isn't needed.",
  storage_full: "Not saved. The space for files is full. Please tell an admin.",
  no_working_days: "Not saved. These are all days off.",
}

/** Why something wasn't saved. */
export function refusalWords(error: Error): string {
  if (!(error instanceof Refused)) {
    return "Not saved. Check your connection, then try again."
  }
  const known = wordsFor[error.code]
  if (known) return known
  return error.fields.length > 0
    ? "Not saved. Check the marked fields."
    : "Not saved. You may not have access to this anymore."
}
