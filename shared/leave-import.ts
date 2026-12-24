/** What HR needs to fill in the Excel file. */
export type LeaveBalanceSheet = {
  types: { id: string; name: string }[]
  people: { number: number; fullName: string; left: Record<string, number> }[]
}

export type LeaveImportProblem = {
  /** Position in the list that was sent, from 0. */
  row: number
  /** "number", or the ID of a leave type. */
  field: string
  /** "own" is a balance of the person importing, which they can't change. */
  code: "invalid" | "unknown" | "repeated" | "own"
}

export type LeaveImportResult = {
  problems: LeaveImportProblem[]
  /** How many balances differ from what is saved. */
  changes: number
  saved: boolean
}
