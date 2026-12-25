import type { UserName } from "./users"
import type { PersonLink } from "./employees"
import type { HeldEquipment } from "./equipment"

export const checklistKinds = ["joining", "leaving"] as const
export type ChecklistKind = (typeof checklistKinds)[number]

/**
 * Who does a task. "self" is the person who joins or leaves, and "manager" is
 * their manager. "someone" is always the same person, such as from IT.
 */
export const taskDoers = ["hr", "manager", "self", "someone"] as const
export type TaskDoer = (typeof taskDoers)[number]

export const mostDaysApart = 366

export type UsualTask = {
  id: string
  kind: ChecklistKind
  title: string
  details: string | null
  /** Days after the joining date or last day. Below zero is before it. */
  days: number
  doer: TaskDoer
  /** For "someone" only. */
  person: PersonLink | null
  active: boolean
}

/** What HR fills in. "person" is an employee ID. */
export type UsualTaskValues = Omit<UsualTask, "id" | "person"> & {
  person: string | null
}

export type ChecklistSummary = {
  id: string
  employee: PersonLink
  kind: ChecklistKind
  /** The joining date, or the last day at work. */
  date: string
  done: number
  total: number
  /** Tasks that should have been done before today. */
  overdue: number
  isCancelled: boolean
}

export type ChecklistTask = {
  id: string
  title: string
  details: string | null
  dueOn: string
  /** Empty when anyone in HR can do it. */
  assignee: PersonLink | null
  doneAt: string | null
  /** The name of whoever marked it as done. */
  doneBy: UserName | null
}

export type Checklist = ChecklistSummary & {
  tasks: ChecklistTask[]
  /** For someone who leaves: what they still have to give back. */
  equipment: HeldEquipment[]
}

export type Checklists = {
  open: ChecklistSummary[]
  /** Finished or cancelled, newest first. */
  closed: ChecklistSummary[]
  /** People who join or leave soon and have no checklist for it yet. */
  notStarted: { employee: PersonLink; kind: ChecklistKind; date: string }[]
}

/** What someone who has to do a task may know. */
export type TaskDetails = ChecklistTask & {
  employee: PersonLink
  kind: ChecklistKind
  date: string
  isCancelled: boolean
  /** For HR only, who can also change the task. */
  checklistId?: string
}

/** A task that waits for the person who asks. */
export type WaitingTask = Pick<
  TaskDetails,
  "id" | "title" | "dueOn" | "employee" | "kind"
>

/** What HR fills in. "person" is an employee ID, or empty for HR. */
export type TaskValues = Pick<ChecklistTask, "title" | "details" | "dueOn"> & {
  person: string | null
}
