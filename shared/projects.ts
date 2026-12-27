import type { PersonLink } from "./employees"
import type { HeldEquipment } from "./equipment"
import type { TaskSummary } from "./tasks"

/** What everyone in the company goes through. HR has a template for each. */
export const projectKinds = ["joining", "leaving"] as const
export type ProjectKind = (typeof projectKinds)[number]

export const longestProjectName = 100
export const mostMembers = 100

export type ProjectSummary = {
  id: string
  name: string
  owner: PersonLink
  /** Everyone can read it. Otherwise only the owner and the members. */
  isOpen: boolean
  /** If someone joins or leaves, that day. */
  endsOn: string | null
  closedAt: string | null
  /** Cancelled tasks don't count. */
  tasks: { done: number; total: number; overdue: number }
  /** Whoever decides about it. If someone joins or leaves, that is all of HR. */
  isOwner: boolean
  /** The owner works on it too, and counts as a member. */
  isMember: boolean
  /** For someone who joins or leaves. Then only HR sees all of it. */
  kind: ProjectKind | null
}

export type ProjectDetails = Omit<ProjectSummary, "tasks"> & {
  description: string | null
  createdAt: string
  /** Without the owner. */
  members: PersonLink[]
  tasks: TaskSummary[]
  canAddTasks: boolean
  /** Who joins or leaves, and when. */
  about: {
    employee: PersonLink
    /** The joining date, or the last day at work. */
    date: string
    /** What someone who leaves still has to give back. */
    equipment: HeldEquipment[]
  } | null
}

/** Someone who joins or leaves soon, without a project for it yet. */
export type ExpectedPerson = {
  employee: PersonLink
  kind: ProjectKind
  date: string
  /** The template to start it from. */
  templateId: string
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
