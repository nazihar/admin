import type {
  ChecklistKind,
  ChecklistSummary,
  TaskDoer,
  UsualTask,
} from "../../shared/checklists"
import { formatDays } from "./format"
import type { Status } from "./status"

export const checklistKindLabels: Record<ChecklistKind, string> = {
  joining: "Joining",
  leaving: "Leaving",
}

/** The day that the tasks of a checklist are counted from. */
export const checklistDayLabels: Record<ChecklistKind, string> = {
  joining: "joining date",
  leaving: "last day",
}

export const taskDoerLabels: Record<TaskDoer, string> = {
  hr: "HR",
  manager: "Their manager",
  self: "The person themself",
  someone: "A certain person",
}

/** Such as "3 days before the joining date". */
export function describeDays({ days, kind }: Pick<UsualTask, "days" | "kind">) {
  const day = `the ${checklistDayLabels[kind]}`
  if (days === 0) return `On ${day}`
  return `${formatDays(Math.abs(days))} ${days < 0 ? "before" : "after"} ${day}`
}

/** The color and word for a task: done, overdue or still to do. */
export function taskStatus(
  { dueOn, doneAt }: { dueOn: string; doneAt?: string | null },
  today: string
): Status {
  if (doneAt) return "done"
  return dueOn < today ? "overdue" : "todo"
}

export function checklistStatus({
  done,
  total,
  overdue,
  isCancelled,
}: ChecklistSummary): Status {
  if (isCancelled) return "cancelled"
  if (done === total) return "done"
  return overdue > 0 ? "overdue" : "todo"
}
