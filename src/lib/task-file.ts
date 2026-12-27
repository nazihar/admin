import { statuses, taskStatus } from "@/lib/status"
import {
  taskPriorityLabels,
  taskRepeatLabels,
  taskTeamLabels,
} from "@/lib/task-words"
import type { TaskSummary } from "../../shared/tasks"
import { officeToday } from "../../shared/today"

const columns: [
  header: string,
  width: number,
  value: (task: TaskSummary) => string,
][] = [
  ["Task", 50, ({ title }) => title],
  ["Project", 30, ({ project }) => project?.name ?? ""],
  [
    "Responsible",
    25,
    ({ assignee, team }) =>
      assignee?.fullName ?? (team ? taskTeamLabels[team] : ""),
  ],
  ["From", 25, ({ giver }) => giver.name],
  // As in the other files, so that Excel sorts them by date.
  ["Due", 12, ({ dueOn }) => dueOn ?? ""],
  ["Repeats", 18, ({ repeats }) => (repeats ? taskRepeatLabels[repeats] : "")],
  ["Priority", 10, ({ priority }) => taskPriorityLabels[priority]],
  ["Status", 12, ({ status }) => statuses[taskStatus[status]].label],
  [
    "Closed on",
    12,
    ({ closedAt }) => (closedAt ? officeToday(new Date(closedAt)) : ""),
  ],
  [
    "Steps done",
    12,
    ({ steps }) => (steps.total > 0 ? `${steps.done} of ${steps.total}` : ""),
  ],
]

/** The sheet with a list of tasks, in the order they are given. */
export const taskSheet = (tasks: TaskSummary[]) => ({
  sheet: "Tasks",
  widths: columns.map(([, width]) => width),
  rows: [
    columns.map(([header]) => header),
    ...tasks.map((task) => columns.map(([, , value]) => value(task))),
  ],
})
