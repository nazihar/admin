import { putBack } from "@/lib/at-once"
import { stepTo } from "@/lib/task-steps"
import type { UserName } from "../../shared/users"
import {
  isClosed,
  movesFor,
  type TaskDetails,
  type TaskEvent,
  type TaskStatus,
  type TaskSummary,
} from "../../shared/tasks"

// How tasks look after a small change, before the server has answered.

/** Every place that keeps a list of tasks under its own name. */
const listNames = ["mine", "given", "following", "tasks"] as const
type Lists = Partial<Record<(typeof listNames)[number], TaskSummary[]>>
/** What the pages with tasks load: one list, or more than one with a name. */
export type LoadedTasks = TaskSummary[] | Lists

/** Changes each list, together with the same list from before. */
export function changeLists<T extends LoadedTasks>(
  now: T,
  change: (tasks: TaskSummary[], before: TaskSummary[]) => TaskSummary[],
  before: T = now
): T {
  if (Array.isArray(now)) return change(now, before as TaskSummary[]) as T
  const changed: Lists = { ...now }
  for (const name of listNames) {
    const tasks = changed[name]
    if (tasks) changed[name] = change(tasks, (before as Lists)[name] ?? tasks)
  }
  return changed as T
}

/** Only steps that need no question, and that don't also take the task. */
export const movesAtOnce = (
  task: Parameters<typeof stepTo>[0],
  status: TaskStatus
) => !task.canTake && task.moves.includes(status) && !stepTo(task, status).ask

type Moving = Pick<TaskSummary, "status" | "moves" | "closedAt">

export function moved<
  T extends Moving & Pick<TaskSummary, "needsCheck" | "isMine" | "isGiver">,
>(task: T, status: TaskStatus, now = new Date()): T {
  const { needsCheck, isMine, isGiver, moves } = task
  return {
    ...task,
    status,
    closedAt: isClosed(status) ? now.toISOString() : null,
    moves: movesFor(
      { status, needsCheck },
      {
        works: isMine,
        // Only they can cancel it, also as the owner of its project.
        gives: isGiver || moves.includes("cancelled"),
        isGiver,
      }
    ),
  }
}

/** On its own page, a finished task can't be changed anymore. */
export const movedDetails = (
  task: TaskDetails,
  status: TaskStatus
): TaskDetails => ({
  ...moved(task, status),
  ...(isClosed(status) && {
    canEdit: false,
    canChangeSteps: false,
    canAssign: null,
    canHandBack: false,
  }),
})

/** Takes back only what a move changed. */
export const movedBack = (
  now: TaskDetails,
  before: TaskDetails
): TaskDetails => {
  const { status, closedAt, moves } = before
  const { canEdit, canChangeSteps, canAssign, canHandBack } = before
  return {
    ...now,
    ...{ status, closedAt, moves },
    ...{ canEdit, canChangeSteps, canAssign, canHandBack },
  }
}

export type StepChange =
  | { type: "addStep"; title: string }
  | { type: "tickStep"; step: number; isDone: boolean }
  | { type: "removeStep"; step: number }

/** What the server doesn't know yet has a number below zero. */
export const isSaved = ({ id }: { id: number }) => id > 0

export function withStep(
  task: TaskDetails,
  change: StepChange,
  newId: number
): TaskDetails {
  const { steps } = task
  switch (change.type) {
    case "addStep": {
      const step = { id: newId, title: change.title.trim(), isDone: false }
      return { ...task, steps: [...steps, step] }
    }
    case "tickStep":
      return {
        ...task,
        steps: steps.map((step) =>
          step.id === change.step ? { ...step, isDone: change.isDone } : step
        ),
      }
    case "removeStep":
      return { ...task, steps: steps.filter(({ id }) => id !== change.step) }
  }
}

export const stepBack = (
  now: TaskDetails,
  before: TaskDetails,
  id: number
): TaskDetails => ({ ...now, steps: putBack(now.steps, before.steps, id) })

export const newComment = (
  id: number,
  by: UserName,
  message: string
): TaskEvent => ({
  id,
  kind: "comment",
  at: new Date().toISOString(),
  by,
  message: message.trim(),
  changed: [],
  assignee: null,
  team: null,
})

/** Whether a task stays on the home page once someone has seen its news. */
export const stillWaits = (task: TaskSummary, today: string) =>
  task.canTake ||
  (task.isGiver && task.status === "to_check") ||
  (task.isMine &&
    (task.status === "todo" || task.status === "in_progress") &&
    task.dueOn !== null &&
    task.dueOn <= today)
