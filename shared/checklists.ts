import type { PersonLink } from "./employees"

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
