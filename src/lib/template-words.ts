import { formatDays } from "@/lib/format"
import type { ProjectKind } from "../../shared/projects"
import type { TemplateDoer } from "../../shared/templates"

export const projectKindLabels: Record<ProjectKind, string> = {
  joining: "Joining",
  leaving: "Leaving",
}

/** The day that the days of the tasks count from. */
export const mainDayOf = (kind: ProjectKind | null) => {
  if (kind === "joining") return "joining date"
  return kind === "leaving" ? "last day" : "end date"
}

/** The same, as the label of a field. */
export const mainDayLabel = (kind: ProjectKind | null) => {
  if (kind === "joining") return "Joining date"
  return kind === "leaving" ? "Last day" : "Ends"
}

/** Such as "3 days before the joining date". */
export function describeDays(days: number | null, kind: ProjectKind | null) {
  const day = `the ${mainDayOf(kind)}`
  if (days === null) return "No date"
  if (days === 0) return `On ${day}`
  return `${formatDays(Math.abs(days))} ${days < 0 ? "before" : "after"} ${day}`
}

export const doerLabels = (
  kind: ProjectKind | null
): Record<TemplateDoer, string> => ({
  self: kind ? "The person themself" : "Whoever starts the project",
  manager: "Their manager",
  hr: "Anyone in HR",
  it: "Anyone in IT",
  someone: "A certain person",
})
