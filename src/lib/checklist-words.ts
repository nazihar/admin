import type {
  ChecklistKind,
  TaskDoer,
  UsualTask,
} from "../../shared/checklists"
import { formatDays } from "./format"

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
