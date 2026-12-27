import {
  useState,
  type ComponentProps,
  type FormEvent,
  type ReactNode,
} from "react"
import {
  CheckIcon,
  EyeIcon,
  HandIcon,
  PlayIcon,
  RotateCcwIcon,
  Undo2Icon,
  XIcon,
} from "lucide-react"

import { AskDialog } from "@/components/ask-dialog"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"
import { buttonTones, statuses, type Tone } from "@/lib/status"
import { useChangeTask, type TaskChange } from "@/lib/task-api"
import { taskProblem } from "@/lib/task-words"
import {
  isClosed,
  longestComment,
  type TaskStatus,
  type TaskSummary,
} from "../../shared/tasks"

type Step = {
  status: TaskStatus
  label: string
  icon: typeof CheckIcon
  /** Color of the status it leads to. Left out for a step back. */
  tone?: Tone
  /** What to ask before others hear about it. Without it, it happens at once. */
  ask?: { title: string; help: string; example: string; isRequired?: boolean }
}

const othersHear = "Everyone who has to do with this task hears about it."

/** The steps that make sense now, with the main one last. */
function stepsFor(task: Pick<TaskSummary, StepField>): Step[] {
  const { status, moves, isMine, isGiver, canTake } = task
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
        help: "Nobody has to do it anymore. You can open it again later.",
        example: "Such as: the client called it off",
      },
    })
  }
  if (isClosed(status)) {
    if (can("todo")) {
      steps.push({
        status: "todo",
        label: "Open again",
        icon: RotateCcwIcon,
        ask: isOwn
          ? undefined
          : {
              title: "Open this task again?",
              help: `It goes back to do. ${othersHear}`,
              example: "Such as: one page is still missing",
            },
      })
    }
    return steps
  }
  if (status === "to_check" && !works && can("in_progress")) {
    steps.push({
      status: "in_progress",
      label: "Send back",
      icon: Undo2Icon,
      ask: {
        title: "Send this back?",
        help: "Say what is missing, so it can be finished.",
        example: "Such as: please add last month's numbers",
        isRequired: true,
      },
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
        example: "Such as: the report is in the shared folder",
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
            example: "Such as: it is in the shared folder",
          },
    })
  }
  return steps
}

type StepField = "status" | "moves" | "isMine" | "isGiver" | "canTake"

/**
 * The step in a list that finishes someone's part. Whoever gave a task to
 * someone else only gets one there when it waits for their check.
 */
const isMainStep = (
  { status }: Step,
  task: Pick<TaskSummary, StepField>
): boolean =>
  !isClosed(task.status) &&
  (status === "to_check" ||
    (status === "done" &&
      (task.isMine || task.canTake || task.status === "to_check")))

export const hasMainStep = (task: Pick<TaskSummary, StepField>) =>
  stepsFor(task).some((step) => isMainStep(step, task))

/** Everything this person can do with a task, in its drawer. */
export function TaskSteps({
  task,
  onlyMain = false,
}: {
  task: Pick<TaskSummary, StepField | "id" | "title">
  /** In a list, only the step that finishes their part. */
  onlyMain?: boolean
}) {
  const all = stepsFor(task)
  const steps = onlyMain ? all.filter((step) => isMainStep(step, task)) : all
  return steps.map((step) => (
    <StepButton
      key={step.label}
      task={task}
      step={step}
      size={onlyMain ? "sm" : undefined}
    />
  ))
}

function StepButton({
  task,
  step,
  size,
}: {
  task: Pick<TaskSummary, "id" | "title">
  step: Step
  size?: "sm"
}) {
  const { status, label, icon: Icon, tone, ask } = step
  const { mutate, error, isPending } = useChangeTask(task.id)

  return (
    <>
      {/* Without a question, there is no other place for it. */}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {taskProblem(error)}
        </p>
      )}
      <ButtonWithMessage
        id={task.id}
        ask={ask}
        label={label}
        yes={
          <>
            <Icon />
            {label}
          </>
        }
        yesClassName={tone && buttonTones[tone]}
        size={size}
        variant={tone ? "default" : "outline"}
        className={tone && buttonTones[tone]}
        aria-label={size && `${label}: ${task.title}`}
        disabled={isPending}
        changeWith={(message) => ({ type: "status", status, message })}
        onClick={() => mutate({ type: "status", status, message: null })}
      />
    </>
  )
}

/** A button that asks for a message first, unless nobody else is concerned. */
function ButtonWithMessage({
  id,
  ask,
  label,
  yes,
  yesClassName,
  changeWith,
  onDone,
  onClick,
  ...button
}: {
  id: string
  ask: Step["ask"]
  label: string
  yes: ReactNode
  yesClassName?: string
  changeWith: (message: string | null) => TaskChange
  onDone?: () => void
} & ComponentProps<typeof Button>) {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <>
      <Button {...button} onClick={ask ? () => setIsOpen(true) : onClick}>
        {yes}
      </Button>
      {ask && (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
          <DialogContent>
            <MessageForm
              id={id}
              ask={ask}
              yes={yes}
              yesClassName={yesClassName}
              yesVariant={label === "Cancel task" ? "destructive" : "default"}
              changeWith={changeWith}
              close={() => setIsOpen(false)}
              onDone={onDone}
            />
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}

function MessageForm({
  id,
  ask,
  yes,
  yesClassName,
  yesVariant,
  changeWith,
  close,
  onDone,
}: {
  id: string
  ask: NonNullable<Step["ask"]>
  yes: ReactNode
  yesClassName?: string
  yesVariant: "default" | "destructive"
  changeWith: (message: string | null) => TaskChange
  close: () => void
  onDone?: () => void
}) {
  const { mutate, error, isPending } = useChangeTask(id)
  const [message, setMessage] = useState("")

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    mutate(changeWith(message.trim() || null), {
      onSuccess: () => {
        close()
        onDone?.()
      },
    })
  }

  return (
    <Form className="flex flex-col gap-4" onSubmit={handleSubmit}>
      <DialogHeader>
        <DialogTitle>{ask.title}</DialogTitle>
        <DialogDescription>{ask.help}</DialogDescription>
      </DialogHeader>
      <FormField
        id="message"
        label={ask.isRequired ? "Message" : "Message (optional)"}
        problem={taskProblem(error)}
      >
        <Textarea
          id="message"
          placeholder={ask.example}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          maxLength={longestComment}
          required={ask.isRequired}
        />
      </FormField>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={close}>
          Go back
        </Button>
        <Button
          type="submit"
          variant={yesVariant}
          className={yesClassName}
          disabled={isPending}
        >
          {yes}
        </Button>
      </DialogFooter>
    </Form>
  )
}

/** For someone who can't do a task that was given to them. */
export function HandBackButton({
  id,
  onDone,
}: {
  id: string
  onDone: () => void
}) {
  return (
    <ButtonWithMessage
      id={id}
      label="Hand back"
      onDone={onDone}
      variant="outline"
      ask={{
        title: "Hand this task back?",
        help: "It returns to whoever it came from. Say why, so they can plan again.",
        example: "Such as: I'm at the client's office all week",
        isRequired: true,
      }}
      yes={
        <>
          <Undo2Icon />
          Hand back
        </>
      }
      changeWith={(message) => ({ type: "hand-back", message: message ?? "" })}
    />
  )
}

/** For a task that waits for anyone in HR or IT. */
export function TakeButton({
  task,
  size,
}: {
  task: Pick<TaskSummary, "id" | "title" | "team">
  size?: "sm"
}) {
  const { mutate, error, isPending, reset } = useChangeTask(task.id)
  const [isOpen, setIsOpen] = useState(false)
  const close = () => {
    setIsOpen(false)
    reset()
  }

  return (
    <>
      <Button
        size={size}
        variant="outline"
        aria-label={size && `Take: ${task.title}`}
        onClick={() => setIsOpen(true)}
      >
        <HandIcon />
        Take
      </Button>
      <AskDialog
        isOpen={isOpen}
        close={close}
        title="Take this task?"
        yes={
          <>
            <HandIcon />
            Take
          </>
        }
        tone={statuses.inProgress.tone}
        problem={taskProblem(error)}
        isPending={isPending}
        onYes={() => mutate({ type: "take" }, { onSuccess: close })}
      >
        You become responsible for it, and the others in{" "}
        {task.team?.toUpperCase()} see that.
      </AskDialog>
    </>
  )
}
