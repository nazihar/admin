import { Refused } from "@/lib/api"
import { formatDate } from "@/lib/format"
import { addDays } from "../../shared/leave-days"
import type { TaskRepeat } from "../../shared/repeats"
import {
  isClosed,
  type TaskEvent,
  type TaskEventKind,
  type TaskPriority,
  type TaskStatus,
  type TaskSummary,
  type TaskTeam,
} from "../../shared/tasks"

export const taskTeamLabels: Record<TaskTeam, string> = {
  hr: "Anyone in HR",
  it: "Anyone in IT",
}

export const taskPriorityLabels: Record<TaskPriority, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  urgent: "Urgent",
}

export const taskRepeatLabels: Record<TaskRepeat, string> = {
  day: "Every working day",
  week: "Every week",
  month: "Every month",
  year: "Every year",
}

/** Whether it should have been done before today. */
export const isOverdue = (
  { status, dueOn }: Pick<TaskSummary, "status" | "dueOn">,
  today: string
) => !isClosed(status) && dueOn !== null && dueOn < today

export const taskDues = [
  "Overdue",
  "Today",
  "Next 7 days",
  "Later",
  "No date",
] as const
export type TaskDue = (typeof taskDues)[number]

/** When something has to be done. Nothing, for what is finished. */
export function dueOf(
  { status, dueOn }: Pick<TaskSummary, "status" | "dueOn">,
  today: string
): TaskDue | null {
  if (isClosed(status)) return null
  if (dueOn === null) return "No date"
  if (dueOn < today) return "Overdue"
  if (dueOn === today) return "Today"
  return dueOn <= addDays(today, 7) ? "Next 7 days" : "Later"
}

/** The nearest date first, then what has none, and what is finished last. */
export const sortTasks = (tasks: TaskSummary[]) => {
  const open = tasks.filter(({ status }) => !isClosed(status))
  const closed = tasks.filter(({ status }) => isClosed(status))
  // Later than any date.
  const last = "9"
  return [
    ...open.toSorted((one, other) =>
      (one.dueOn ?? last).localeCompare(other.dueOn ?? last)
    ),
    ...closed.toSorted((one, other) =>
      (other.closedAt ?? "").localeCompare(one.closedAt ?? "")
    ),
  ]
}

export type TaskFilters = {
  search: string
  statuses: string[]
  dues: string[]
  priorities: string[]
  /** The employee IDs of who does them. */
  people: string[]
}

export const openStatuses: TaskStatus[] = ["todo", "in_progress", "to_check"]

export function findTasks(
  tasks: TaskSummary[],
  { search, statuses, dues, priorities, people }: TaskFilters,
  today: string
): TaskSummary[] {
  const words = search.trim().toLowerCase().split(/\s+/)
  return tasks.filter((task) => {
    const text = [
      task.title,
      task.assignee?.fullName,
      task.giver.name,
      task.project?.name,
    ]
      .join(" ")
      .toLowerCase()
    return (
      words.every((word) => text.includes(word)) &&
      (statuses.length === 0 || statuses.includes(task.status)) &&
      (dues.length === 0 || dues.includes(dueOf(task, today) ?? "")) &&
      (priorities.length === 0 || priorities.includes(task.priority)) &&
      (people.length === 0 || people.includes(task.assignee?.code ?? ""))
    )
  })
}

const newsWords: Record<NonNullable<TaskSummary["news"]>, string> = {
  created: "New task",
  assigned: "Given to someone else",
  comment: "New comment",
  mentioned: "Someone named you",
  changed: "Changed",
  taken: "Someone took it",
  handed_back: "Handed back",
  started: "Started",
  stopped: "Stopped",
  sent_to_check: "Ready to check",
  sent_back: "Sent back to you",
  done: "Done",
  reopened: "Opened again",
  cancelled: "Cancelled",
  repeated: "Came back",
  handed_over: "New task, from someone who left",
}

/** Why a task is under the bell. */
export function whyWaiting(task: TaskSummary, today: string): string {
  if (task.news === "assigned" && task.isMine) return "New task"
  if (task.news) return newsWords[task.news]
  if (task.canTake) return `Waits for anyone in ${task.team?.toUpperCase()}`
  if (task.status === "to_check") return "Ready to check"
  if (!task.dueOn) return "To do"
  return isOverdue(task, today)
    ? `Was due ${formatDate(task.dueOn)}`
    : "Due today"
}

const fieldWords: Record<string, string> = {
  title: "title",
  details: "details",
  dueOn: "due date",
  priority: "priority",
  needsCheck: "check at the end",
  isPrivate: "who can see it",
  repeats: "repeating",
  followers: "followers",
  projectId: "project",
}

const eventWords: Record<
  Exclude<TaskEventKind, "comment" | "changed" | "assigned" | "handed_over">,
  string
> = {
  created: "Gave this task",
  taken: "Took it",
  handed_back: "Handed it back",
  started: "Started on it",
  stopped: "Moved it back to do",
  sent_to_check: "Sent it to be checked",
  sent_back: "Sent it back",
  done: "Marked it as done",
  reopened: "Opened it again",
  cancelled: "Cancelled it",
  repeated: "Finished the last one, so this one came",
}

const receiverOf = ({ assignee, team }: TaskEvent) =>
  assignee?.fullName ?? team?.toUpperCase() ?? "someone else"

/** What someone did, for the history. A comment needs no words. */
export function describeTaskEvent(event: TaskEvent): string | null {
  switch (event.kind) {
    case "comment":
      return null
    case "changed":
      return `Changed the ${event.changed.map((field) => fieldWords[field] ?? field).join(", ")}`
    case "assigned":
      return `Gave it to ${receiverOf(event)}`
    case "handed_over":
      return `Went to ${receiverOf(event)}, because whoever had it left the company`
    default:
      return eventWords[event.kind]
  }
}

/** Why something about a task wasn't saved. */
export function taskProblem(error: Error | null): string | null {
  if (!error) return null
  return error instanceof Refused
    ? "Not saved. Someone may have changed this task a moment ago. Look at it again, then try once more."
    : "Not saved. Check your connection, then try again."
}
