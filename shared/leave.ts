import type { LeaveType } from "./leave-settings"

export const leaveEntryKinds = [
  "granted",
  "corrected",
  "used",
  "returned",
] as const
export type LeaveEntryKind = (typeof leaveEntryKinds)[number]

/** One line that explains the balance. */
export type LeaveEntry = {
  id: string
  kind: LeaveEntryKind
  /** Below zero when days were used or taken away. */
  days: number
  note: string | null
  /** The day it was written down. */
  date: string
}

export type LeaveBalance = {
  type: Pick<LeaveType, "id" | "name" | "grant" | "instructions" | "active">
  /** Empty for a type without a balance. */
  left: number | null
  /** Newest first. This year's for a yearly type, otherwise all of them. */
  entries: LeaveEntry[]
}

export type EmployeeLeave = {
  code: string
  fullName: string
  /** HR may correct everyone's balances except their own. */
  canCorrect: boolean
  balances: LeaveBalance[]
}
