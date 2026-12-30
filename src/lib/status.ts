// The one place that decides which color a status has. Badges and the buttons
// that lead to a status use the same tone, so they always match.

import type { MemoStatus } from "../../shared/memos"
import type { OfficeStatus } from "../../shared/office-requests"
import type { RequestSummary } from "../../shared/requests"
import type { TaskStatus } from "../../shared/tasks"

export type Tone =
  "green" | "amber" | "orange" | "blue" | "cyan" | "red" | "violet" | "gray"

export const badgeTones: Record<Tone, string> = {
  green: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300",
  amber: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  orange:
    "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300",
  cyan: "bg-cyan-100 text-cyan-800 dark:bg-cyan-950 dark:text-cyan-300",
  blue: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300",
  red: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  violet:
    "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300",
  gray: "bg-muted text-muted-foreground",
}

/** For a line that stands out on a page. */
export const alertTones = {
  green:
    "border-green-200 bg-green-50 text-green-900 dark:border-green-900 dark:bg-green-950 dark:text-green-200",
  amber:
    "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200",
  cyan: "border-cyan-200 bg-cyan-50 text-cyan-950 dark:border-cyan-900 dark:bg-cyan-950 dark:text-cyan-200",
  blue: "border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-900 dark:bg-blue-950 dark:text-blue-200",
}

export const buttonTones: Record<Tone, string> = {
  green: "bg-green-700 text-white hover:bg-green-800",
  amber: "bg-amber-700 text-white hover:bg-amber-800",
  orange: "bg-orange-700 text-white hover:bg-orange-800",
  cyan: "bg-cyan-700 text-white hover:bg-cyan-800",
  blue: "bg-blue-700 text-white hover:bg-blue-800",
  red: "bg-red-700 text-white hover:bg-red-800",
  violet: "bg-violet-700 text-white hover:bg-violet-800",
  gray: "bg-muted text-foreground hover:bg-muted/80",
}

export const statuses = {
  confirmed: { label: "Confirmed", tone: "green" },
  probation: { label: "On probation", tone: "amber" },
  notice: { label: "On notice", tone: "blue" },
  left: { label: "Left", tone: "gray" },
  pending: { label: "Waiting", tone: "amber" },
  waitingManager: { label: "Waiting for manager", tone: "amber" },
  accepted: { label: "Accepted", tone: "green" },
  waitingPaper: { label: "Waiting for signed paper", tone: "cyan" },
  waitingHr: { label: "Waiting for HR", tone: "amber" },
  approved: { label: "Approved", tone: "green" },
  refused: { label: "Refused", tone: "red" },
  active: { label: "Active", tone: "green" },
  invited: { label: "Invited", tone: "amber" },
  disabled: { label: "Switched off", tone: "red" },
  none: { label: "No login", tone: "gray" },
  withdrawn: { label: "Withdrawn", tone: "gray" },
  cancelled: { label: "Cancelled", tone: "gray" },
  present: { label: "Present", tone: "green" },
  home: { label: "Work from home", tone: "blue" },
  visit: { label: "Field work", tone: "blue" },
  late: { label: "Late", tone: "amber" },
  notIn: { label: "Not in yet", tone: "orange" },
  half: { label: "Half day", tone: "amber" },
  absent: { label: "Absent", tone: "red" },
  missing: { label: "Punch missing", tone: "red" },
  leave: { label: "On leave", tone: "blue" },
  holiday: { label: "Holiday", tone: "gray" },
  weekend: { label: "Weekend", tone: "gray" },
  open: { label: "Not complete", tone: "gray" },
  todo: { label: "To do", tone: "amber" },
  overdue: { label: "Overdue", tone: "red" },
  given: { label: "Given out", tone: "blue" },
  available: { label: "Available", tone: "green" },
  shared: { label: "Shared", tone: "violet" },
  repair: { label: "In repair", tone: "amber" },
  repaired: { label: "Repaired", tone: "green" },
  lost: { label: "Lost", tone: "red" },
  sold: { label: "Sold", tone: "gray" },
  retired: { label: "Not in use", tone: "gray" },
  below: { label: "Fine", tone: "green" },
  near: { label: "Getting full", tone: "amber" },
  almost: { label: "Almost full", tone: "red" },
  unknown: { label: "Not read yet", tone: "gray" },
  notStarted: { label: "Not started", tone: "amber" },
  on: { label: "On", tone: "green" },
  off: { label: "Off", tone: "gray" },
  new: { label: "New", tone: "blue" },
  inProgress: { label: "In progress", tone: "violet" },
  toCheck: { label: "To check", tone: "blue" },
  shown: { label: "On the home page", tone: "green" },
  ended: { label: "Ended", tone: "gray" },
  closed: { label: "Closed", tone: "gray" },
  done: { label: "Done", tone: "green" },
  connected: { label: "Connected", tone: "green" },
  silent: { label: "Not connected", tone: "red" },
  waitingDevice: { label: "Waiting for the device", tone: "amber" },
  // A priority often stands beside a status, so they share few colors.
  low: { label: "Low", tone: "gray" },
  medium: { label: "Medium", tone: "cyan" },
  high: { label: "High", tone: "orange" },
  urgent: { label: "Urgent", tone: "red" },
  usual: { label: "Usual shift", tone: "blue" },
  planned: { label: "Planned", tone: "blue" },
  passed: { label: "Passed", tone: "red" },
  check: { label: "Check", tone: "red" },
  draft: { label: "Draft", tone: "gray" },
  returned: { label: "Returned", tone: "orange" },
  takenBack: { label: "Taken back", tone: "violet" },
  signed: { label: "Signed", tone: "green" },
  emailAtOnce: { label: "At once", tone: "blue" },
  emailMorning: { label: "In the morning", tone: "amber" },
  emailNever: { label: "No email", tone: "gray" },
  notSetUp: { label: "Not set up", tone: "gray" },
} as const satisfies Record<string, { label: string; tone: Tone }>

export type Status = keyof typeof statuses

export const officeStatus: Record<OfficeStatus, Status> = {
  pending: "waitingManager",
  new: "new",
  in_progress: "inProgress",
  done: "done",
  refused: "refused",
  withdrawn: "withdrawn",
}

export const taskStatus: Record<TaskStatus, Status> = {
  todo: "todo",
  in_progress: "inProgress",
  to_check: "toCheck",
  done: "done",
  cancelled: "cancelled",
}

export const memoStatus: Record<MemoStatus, Status> = {
  draft: "draft",
  waiting: "pending",
  returned: "returned",
  taken_back: "takenBack",
  paper: "waitingPaper",
  approved: "approved",
  cancelled: "cancelled",
}

/** Says whose answer it is when both the manager and HR have to give one. */
export const requestStatus = (request: RequestSummary): Status =>
  request.kind === "office"
    ? officeStatus[request.status]
    : request.kind === "profile_change" || !request.waitingFor
      ? request.status
      : request.waitingFor === "hr"
        ? "waitingHr"
        : "waitingManager"
