import {
  ArrowRightIcon,
  CheckIcon,
  EyeIcon,
  PlayIcon,
  RotateCcwIcon,
  Undo2Icon,
  XIcon,
} from "lucide-react"

import { statuses, taskStatus, type Tone } from "@/lib/status"
import { isClosed, type TaskStatus, type TaskSummary } from "../../shared/tasks"

// The steps that lead from one status to another: what they are called, and
// what is asked before others hear about them.

export type Step = {
  status: TaskStatus
  label: string
  icon: typeof CheckIcon
  /** Color of the status it leads to. Left out for a step back. */
  tone?: Tone
  /** What to ask before others hear about it. Without it, it happens at once. */
  ask?: { title: string; help: string; hint: string; isRequired?: boolean }
}

const sendBack = {
  title: "Send this back?",
  help: "Say what is missing, so it can be finished.",
  hint: "What is missing or needs to change",
  isRequired: true,
}
const othersHear = "Everyone who has to do with this task hears about it."
const reopen = {
  title: "Open this task again?",
  help: "Everyone who has to do with this task hears that it isn't finished.",
  hint: "What still needs to be done",
}

/** The steps that make sense now, with the main one last. */
export function stepsFor(
  task: Pick<TaskSummary, StepField> & Partial<Pick<TaskSummary, "repeats">>
): Step[] {
  const { status, moves, isMine, isGiver, canTake, repeats } = task
  const works = isMine || canTake
  // Nobody else waits for what people gave themselves.
  const isOwn = isMine && isGiver
  const can = (move: TaskStatus) => moves.includes(move)
  const steps: Step[] = []

  if (can("cancelled")) {
    steps.push({
      status: "cancelled",
      label: "Cancel task",
      icon: XIcon,
      ask: {
        title: "Cancel this task?",
        help: repeats
          ? "Nobody has to do it anymore, and it doesn't come back. You can open it again later."
          : "Nobody has to do it anymore. You can open it again later.",
        hint: "Why it is no longer needed",
      },
    })
  }
  if (isClosed(status)) {
    if (can("todo")) {
      steps.push({
        status: "todo",
        label: "Open again",
        icon: RotateCcwIcon,
        ask: isOwn ? undefined : reopen,
      })
    }
    return steps
  }
  if (status === "to_check" && !works && can("in_progress")) {
    steps.push({
      status: "in_progress",
      label: "Send back",
      icon: Undo2Icon,
      ask: sendBack,
    })
  } else if (works && status === "to_check" && can("in_progress")) {
    steps.push({
      status: "in_progress",
      label: "Not ready yet",
      icon: Undo2Icon,
    })
  }
  if (works && status === "in_progress" && can("todo")) {
    steps.push({ status: "todo", label: "Back to do", icon: Undo2Icon })
  }
  if (works && status === "todo" && can("in_progress")) {
    steps.push({
      status: "in_progress",
      label: "In progress",
      icon: PlayIcon,
      tone: statuses.inProgress.tone,
    })
  }
  if (can("to_check")) {
    steps.push({
      status: "to_check",
      label: "Send to check",
      icon: EyeIcon,
      tone: statuses.toCheck.tone,
      ask: {
        title: "Send this to be checked?",
        help: "Whoever gave you the task looks at it, and then it is done.",
        hint: "What to look at, and where to find it",
      },
    })
  }
  if (can("done")) {
    steps.push({
      status: "done",
      label: "Done",
      icon: CheckIcon,
      tone: statuses.done.tone,
      ask: isOwn
        ? undefined
        : {
            title: "Mark this as done?",
            help: othersHear,
            hint: "What was done, or where to find it",
          },
    })
  }
  return steps
}

export type StepField = "status" | "moves" | "isMine" | "isGiver" | "canTake"

/**
 * The step in a list that finishes someone's part. Whoever gave a task to
 * someone else only gets one there when it waits for their check.
 */
export const isMainStep = (
  { status }: Step,
  task: Pick<TaskSummary, StepField>
): boolean =>
  !isClosed(task.status) &&
  (status === "to_check" ||
    (status === "done" &&
      (task.isMine || task.canTake || task.status === "to_check")))

export const hasMainStep = (task: Pick<TaskSummary, StepField>) =>
  stepsFor(task).some((step) => isMainStep(step, task))

/** Cancelling is rare, so on a phone it is not beside the other steps. */
export const isRareStep = ({ status }: Step) => status === "cancelled"

export const hasRareStep = (task: Pick<TaskSummary, StepField>) =>
  stepsFor(task).some(isRareStep)

export const hasUsualStep = (task: Pick<TaskSummary, StepField>) =>
  stepsFor(task).some((step) => !isRareStep(step))

/** The step to any status that a board lets this person choose. */
export function stepTo(
  task: Pick<TaskSummary, StepField>,
  status: TaskStatus
): Step {
  const known = stepsFor(task).find((one) => one.status === status)
  if (known) return known
  const { label, tone } = statuses[taskStatus[status]]
  const works = task.isMine || task.canTake
  const isOwn = task.isMine && task.isGiver
  const step = { status, label, icon: ArrowRightIcon, tone }
  if (isClosed(task.status)) return isOwn ? step : { ...step, ask: reopen }
  if (works) return step
  if (task.status === "to_check") return { ...step, ask: sendBack }
  return {
    ...step,
    ask: {
      title: `Move this to "${label}"?`,
      help: "Usually, whoever is responsible does this.",
      hint: "Why you are moving it",
    },
  }
}
