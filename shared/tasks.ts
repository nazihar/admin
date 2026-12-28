import type { PersonLink } from "./employees"
import type { TaskRepeat } from "./repeats"
import type { UserName } from "./users"

export const taskStatuses = [
  "todo",
  "in_progress",
  "to_check",
  "done",
  "cancelled",
] as const
export type TaskStatus = (typeof taskStatuses)[number]

export const isClosed = (status: TaskStatus) =>
  status === "done" || status === "cancelled"

export const taskPriorities = ["low", "medium", "high", "urgent"] as const
export type TaskPriority = (typeof taskPriorities)[number]

/** A task can wait for anyone in HR or IT, until one of them takes it. */
export const taskTeams = ["hr", "it"] as const
export type TaskTeam = (typeof taskTeams)[number]

export const longestTitle = 150
export const longestText = 4000
export const longestComment = 2000
export const mostSteps = 50

/** What someone has to do with a task. */
export type TaskPart = {
  /** They are responsible, or could take it for their team. */
  works: boolean
  /** They gave it, or its project is theirs. */
  gives: boolean
  isGiver: boolean
}

/**
 * The statuses that someone can move a task to. Screens and the server use the
 * same rule, and the server decides.
 */
export function movesFor(
  { status, needsCheck }: { status: TaskStatus; needsCheck: boolean },
  { works, gives, isGiver }: TaskPart
): TaskStatus[] {
  if (!works && !gives) return []
  // The owner of a project doesn't check their own work for someone else.
  const canFinish = !needsCheck || isGiver || (gives && !works)
  if (status === "cancelled") return gives ? ["todo"] : []
  // Nobody opens again what someone else checked.
  if (status === "done" && !canFinish) return []
  const moves: TaskStatus[] = ["todo", "in_progress"]
  if (works && !canFinish) moves.push("to_check")
  if (canFinish) moves.push("done")
  if (gives && status !== "done") moves.push("cancelled")
  return moves.filter((move) => move !== status)
}

export type TaskEventKind =
  | "created"
  | "comment"
  | "changed"
  | "assigned"
  | "taken"
  | "handed_back"
  | "started"
  | "stopped"
  | "sent_to_check"
  | "sent_back"
  | "done"
  | "reopened"
  | "cancelled"
  /** Came back by itself, once the last one was done. */
  | "repeated"
  /** Whoever had it left the company. */
  | "handed_over"

export type TaskProject = {
  id: string
  name: string
  /** Someone can have a task in a project without seeing the rest of it. */
  canOpen: boolean
}

export type TaskSummary = {
  id: string
  title: string
  status: TaskStatus
  priority: TaskPriority
  dueOn: string | null
  /** Empty until someone in the team takes it. */
  assignee: PersonLink | null
  team: TaskTeam | null
  giver: UserName
  needsCheck: boolean
  isPrivate: boolean
  repeats: TaskRepeat | null
  steps: { done: number; total: number }
  closedAt: string | null
  /** The last thing others did that this person hasn't seen. */
  news: TaskEventKind | "mentioned" | null
  project: TaskProject | null
  isMine: boolean
  /** Whether this person gave it. */
  isGiver: boolean
  /** Waits for anyone in this person's team. */
  canTake: boolean
  /** The statuses this person can move it to. */
  moves: TaskStatus[]
}

export type TaskLists = {
  /** To do for this person, or for their team while nobody took it. */
  mine: TaskSummary[]
  /** Given to others. */
  given: TaskSummary[]
  following: TaskSummary[]
}

/** The lists, and whether older finished tasks were left out. */
export type OwnTasks = TaskLists & { hasOlder: boolean }

export type TeamTasks = {
  hasOlder: boolean
  /** Everyone who reports to this person. */
  people: PersonLink[]
  tasks: TaskSummary[]
}

export type TaskStep = { id: number; title: string; isDone: boolean }

export type TaskEvent = {
  id: number
  kind: TaskEventKind
  at: string
  by: UserName
  message: string | null
  changed: string[]
  /** Who got it, for "assigned" and "handed_over". */
  assignee: PersonLink | null
  team: TaskTeam | null
}

export type TaskDetails = Omit<TaskSummary, "steps"> & {
  details: string | null
  createdAt: string
  steps: TaskStep[]
  followers: PersonLink[]
  /** Oldest first. */
  events: TaskEvent[]
  canEdit: boolean
  /** Tick, add and remove steps. */
  canChangeSteps: boolean
  /** To anyone for the giver, and within their team for a manager. */
  canAssign: "anyone" | "team" | null
  canHandBack: boolean
  /** Whoever only sees it because its project is open to everyone can't. */
  canComment: boolean
  canUnfollow: boolean
}

/** People are employee IDs. Either a person or a team does it. */
export type NewTask = {
  title: string
  details: string | null
  person: string | null
  team: TaskTeam | null
  dueOn: string | null
  priority: TaskPriority
  needsCheck: boolean
  isPrivate: boolean
  /** Only with a due date. */
  repeats: TaskRepeat | null
  steps: string[]
  followers: string[]
  projectId: string | null
}

export type TaskChanges = Partial<Omit<NewTask, "person" | "team" | "steps">>

export type TaskEmails = {
  /** One email in the morning, only when there is something to tell. */
  morning: boolean
}

/** Why a day may not suit someone. */
export type TaskDay = {
  /** "Weekend", or the name of the holiday. */
  dayOff: string | null
  isAway: boolean
}
