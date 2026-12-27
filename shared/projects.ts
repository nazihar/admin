import type { PersonLink } from "./employees"
import type { TaskSummary } from "./tasks"

export const longestProjectName = 100
export const mostMembers = 100

export type ProjectSummary = {
  id: string
  name: string
  owner: PersonLink
  /** Everyone can read it. Otherwise only the owner and the members. */
  isOpen: boolean
  endsOn: string | null
  closedAt: string | null
  /** Cancelled tasks don't count. */
  tasks: { done: number; total: number; overdue: number }
  isOwner: boolean
  /** The owner works on it too, and counts as a member. */
  isMember: boolean
}

export type ProjectDetails = Omit<ProjectSummary, "tasks"> & {
  description: string | null
  createdAt: string
  /** Without the owner. */
  members: PersonLink[]
  tasks: TaskSummary[]
  canAddTasks: boolean
}

/** People are employee IDs. Whoever starts a project owns it. */
export type NewProject = {
  name: string
  description: string | null
  members: string[]
  isOpen: boolean
  endsOn: string | null
}

export type ProjectChanges = Partial<NewProject & { owner: string }>
