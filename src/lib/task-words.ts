import { Refused } from "@/lib/api"
import { formatDate } from "@/lib/format"
import { addDays } from "../../shared/leave-days"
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
  normal: "Normal",
  high: "High",
  urgent: "Urgent",
}

/** Whether it should have been done before today. */
export const isOverdue = (
  { status, dueOn }: Pick<TaskSummary, "status" | "dueOn">,
  today: string
) => !isClosed(status) && dueOn !== null && dueOn < today

/** In the order that a list shows them. */
const groups = [
  "To check",
  "Overdue",
  "Today",
  "Next 7 days",
  "Later",
  "No date",
  "Being checked",
  "Finished",
] as const
export type TaskGroup = (typeof groups)[number]

/** What to look at first. The giver checks what the others only wait for. */
export function taskGroup(
  task: Pick<TaskSummary, "status" | "dueOn" | "isGiver">,
  today: string
): TaskGroup {
  if (isClosed(task.status)) return "Finished"
  if (task.status === "to_check") {
    return task.isGiver ? "To check" : "Being checked"
  }
  if (task.dueOn === null) return "No date"
  if (task.dueOn < today) return "Overdue"
  if (task.dueOn === today) return "Today"
  return task.dueOn <= addDays(today, 7) ? "Next 7 days" : "Later"
}

/** Keeps the order inside each group. */
export const inGroups = (tasks: TaskSummary[], today: string) =>
  tasks.toSorted(
    (one, other) =>
      groups.indexOf(taskGroup(one, today)) -
      groups.indexOf(taskGroup(other, today))
  )

export type TaskFilters = {
  search: string
  statuses: string[]
  priorities: string[]
}

export const openStatuses: TaskStatus[] = ["todo", "in_progress", "to_check"]

export function findTasks(
  tasks: TaskSummary[],
  { search, statuses, priorities }: TaskFilters
): TaskSummary[] {
  const words = search.trim().toLowerCase().split(/\s+/)
  return tasks.filter((task) => {
    const text = [task.title, task.assignee?.fullName, task.giver.name]
      .join(" ")
      .toLowerCase()
    return (
      words.every((word) => text.includes(word)) &&
      (statuses.length === 0 || statuses.includes(task.status)) &&
      (priorities.length === 0 || priorities.includes(task.priority))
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
  followers: "followers",
}

const eventWords: Record<
  Exclude<TaskEventKind, "comment" | "changed" | "assigned">,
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
}

/** What someone did, for the history. A comment needs no words. */
export function describeTaskEvent(event: TaskEvent): string | null {
  switch (event.kind) {
    case "comment":
      return null
    case "changed":
      return `Changed the ${event.changed.map((field) => fieldWords[field] ?? field).join(", ")}`
    case "assigned":
      return `Gave it to ${
        event.assignee?.fullName ??
        (event.team ? event.team.toUpperCase() : "someone else")
      }`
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
