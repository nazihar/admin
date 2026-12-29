import {
  useState,
  type ComponentProps,
  type FormEvent,
  type ReactNode,
} from "react"
import { HandIcon, Undo2Icon } from "lucide-react"

import { useCloseMoreAfter } from "@/hooks/use-close-more"
import { AskDialog } from "@/components/ask-dialog"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { WaitingButton } from "@/components/waiting-button"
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
import { buttonTones, statuses } from "@/lib/status"
import { useChangeTask, useFailedMove, type TaskChange } from "@/lib/task-api"
import {
  isMainStep,
  isRareStep,
  stepsFor,
  stepTo,
  type Step,
  type StepField,
} from "@/lib/task-steps"
import { taskProblem } from "@/lib/task-words"
import {
  longestComment,
  type TaskStatus,
  type TaskSummary,
} from "../../shared/tasks"

/** What this person can do with a task. */
export function TaskSteps({
  task,
  which,
}: {
  task: Pick<TaskSummary, StepField | "id" | "title">
  /** In a list, only the step that finishes their part, which is the main one. */
  which: "main" | "usual" | "rare"
}) {
  const steps = stepsFor(task).filter((step) =>
    which === "main"
      ? isMainStep(step, task)
      : isRareStep(step) === (which === "rare")
  )
  return steps.map((step) => (
    <StepButton
      key={step.label}
      task={task}
      step={step}
      size={which === "main" ? "sm" : undefined}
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
  const { mutate, isPending } = useChangeTask(task.id)
  const failed = useFailedMove(task.id, status)
  const error = ask ? null : failed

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
        isWaiting={isPending}
        changeWith={(message) => ({ type: "status", status, message })}
        onClick={() => mutate({ type: "status", status, message: null })}
      />
    </>
  )
}

/** Asks for a message before a task moves to another status on a board. */
export function MoveDialog({
  task,
  status,
  isOpen,
  close,
}: {
  task: Pick<TaskSummary, StepField | "id">
  status: TaskStatus
  isOpen: boolean
  close: () => void
}) {
  const { label, icon: Icon, tone, ask } = stepTo(task, status)
  return (
    ask && (
      <Dialog open={isOpen} onOpenChange={(open) => !open && close()}>
        <DialogContent>
          <MessageForm
            id={task.id}
            ask={ask}
            yes={
              <>
                <Icon />
                {label}
              </>
            }
            yesClassName={tone && buttonTones[tone]}
            yesVariant={status === "cancelled" ? "destructive" : "default"}
            changeWith={(message) => ({ type: "status", status, message })}
            close={close}
          />
        </DialogContent>
      </Dialog>
    )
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
  isWaiting = false,
  ...button
}: {
  id: string
  ask: Step["ask"]
  label: string
  yes: ReactNode
  yesClassName?: string
  changeWith: (message: string | null) => TaskChange
  onDone?: () => void
  /** Only without a question, which has a button of its own that waits. */
  isWaiting?: boolean
} & ComponentProps<typeof Button>) {
  const [isOpen, setIsOpen] = useState(false)
  useCloseMoreAfter(isOpen || isWaiting)

  return (
    <>
      <WaitingButton
        {...button}
        isWaiting={isWaiting}
        onClick={ask ? () => setIsOpen(true) : onClick}
      >
        {yes}
      </WaitingButton>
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
          placeholder={ask.hint}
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
        <WaitingButton
          type="submit"
          variant={yesVariant}
          className={yesClassName}
          isWaiting={isPending}
        >
          {yes}
        </WaitingButton>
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
        hint: "Why you can't do it",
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
