import type { PersonLink } from "./employees"
import type { ProjectKind } from "./projects"
import type { TaskPriority } from "./tasks"

/**
 * Who does a task. "self" is whoever starts the project, or the person who
 * joins or leaves, and "manager" is their manager. "someone" is always the
 * same person.
 */
export const templateDoers = ["self", "manager", "hr", "it", "someone"] as const
export type TemplateDoer = (typeof templateDoers)[number]

export const mostDaysApart = 366
export const mostTemplateTasks = 100

export type TemplateTask = {
  id: string
  title: string
  details: string | null
  /** Days after the main date. Below zero is before it. */
  days: number | null
  doer: TemplateDoer
  /** For "someone" only. */
  person: PersonLink | null
  priority: TaskPriority
  steps: string[]
}

export type TemplateSummary = {
  id: string
  name: string
  description: string | null
  /** For someone who joins or leaves. Only HR sees and uses these two. */
  kind: ProjectKind | null
  /** How many tasks it has. */
  tasks: number
}

export type Templates = {
  all: TemplateSummary[]
  canAdd: boolean
}

export type TemplateDetails = Omit<TemplateSummary, "tasks"> & {
  /** In the order of their days. */
  tasks: TemplateTask[]
  canChange: boolean
  /** The two for joining and leaving stay. */
  canRemove: boolean
}

export type NewTemplate = {
  name: string
  description: string | null
  /** Copies the tasks of a project. */
  projectId: string | null
}

export type TemplateChanges = Partial<Omit<NewTemplate, "projectId">>

/** "person" is an employee ID. */
export type TemplateTaskValues = Omit<TemplateTask, "id" | "person"> & {
  person: string | null
}

/** What is asked before a project starts from a template. */
export type ProjectStart = {
  /** Left out for someone who joins or leaves, whose name it gets. */
  name: string | null
  /** The day that the days of the tasks count from. */
  date: string
  /** The employee ID of whoever joins or leaves. */
  person: string | null
  members: string[]
  isOpen: boolean
}
