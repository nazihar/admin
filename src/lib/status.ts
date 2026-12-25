// The one place that decides which color a status has. Badges and the buttons
// that lead to a status use the same tone, so they always match.

export type Tone = "green" | "amber" | "blue" | "red" | "gray"

export const badgeTones: Record<Tone, string> = {
  green: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300",
  amber: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  blue: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300",
  red: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  gray: "bg-muted text-muted-foreground",
}

export const buttonTones: Record<Tone, string> = {
  green: "bg-green-700 text-white hover:bg-green-800",
  amber: "bg-amber-700 text-white hover:bg-amber-800",
  blue: "bg-blue-700 text-white hover:bg-blue-800",
  red: "bg-red-700 text-white hover:bg-red-800",
  gray: "bg-muted text-foreground hover:bg-muted/80",
}

export const statuses = {
  confirmed: { label: "Confirmed", tone: "green" },
  probation: { label: "On probation", tone: "amber" },
  notice: { label: "On notice", tone: "blue" },
  left: { label: "Left", tone: "gray" },
  pending: { label: "Waiting", tone: "amber" },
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
  late: { label: "Late", tone: "amber" },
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
  retired: { label: "Not in use", tone: "gray" },
  below: { label: "Fine", tone: "green" },
  near: { label: "Getting full", tone: "amber" },
  almost: { label: "Almost full", tone: "red" },
  unknown: { label: "Not read yet", tone: "gray" },
  done: { label: "Done", tone: "green" },
} as const satisfies Record<string, { label: string; tone: Tone }>

export type Status = keyof typeof statuses
