import type { JobListName } from "./lists"

/** Enough for this office, and small enough for one request on a free plan. */
export const mostImported = 300

export type ImportProblem = {
  /** Position in the list that was sent, from 0. */
  row: number
  field: string
  /**
   * "taken" is in use already, "repeated" is twice in the file, and "own" is
   * about the person importing, who can't change that.
   */
  code: "invalid" | "taken" | "repeated" | "unknown" | "own"
}

export type ImportResult = {
  problems: ImportProblem[]
  /** Names that are not in HR's lists yet. Importing adds them. */
  newNames: Record<JobListName, string[]>
  /** Emails that already sign in. Only an admin can connect those logins. */
  existingLogins: string[]
  /** Whether the people were added, or only checked. */
  added: boolean
}
