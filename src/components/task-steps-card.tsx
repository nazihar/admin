import { useState, type FormEvent, type ReactNode } from "react"
import { PlusIcon, XIcon } from "lucide-react"

import { Form } from "@/components/form"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Progress } from "@/components/ui/progress"
import { useChangeTask } from "@/lib/task-api"
import { isSaved, type StepChange } from "@/lib/task-at-once"
import { taskProblem } from "@/lib/task-words"
import { cn } from "@/lib/utils"
import {
  longestTitle,
  mostSteps,
  type TaskDetails,
  type TaskStep,
} from "../../shared/tasks"

/** The smaller things a task is made of, which people tick one by one. */
export function TaskStepsCard({ task }: { task: TaskDetails }) {
  const { id, steps, canChangeSteps } = task
  const { mutateAsync } = useChangeTask(id)
  const [failed, setFailed] = useState<FailedStep | null>(null)
  const done = steps.filter(({ isDone }) => isDone).length
  if (steps.length === 0 && !canChangeSteps) return null

  // It shows at once, and goes back if it could not be saved.
  const change: ChangeStep = async (change) => {
    setFailed(null)
    try {
      await mutateAsync(change)
      return true
    } catch (error) {
      setFailed({ change, error: error as Error })
      return false
    }
  }
  const problemOf = (step: TaskStep) =>
    failed && failed.change.type !== "addStep" && failed.change.step === step.id
      ? taskProblem(failed.error)
      : null

  return (
    <Card role="group" aria-label="Steps">
      <CardHeader className="border-b">
        <CardTitle>Steps</CardTitle>
        {steps.length > 0 && (
          <CardAction className="text-sm text-muted-foreground">
            {done} of {steps.length} done
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {steps.length > 0 && (
          <>
            <Progress
              value={(done / steps.length) * 100}
              aria-label="Steps done"
            />
            <ul className="flex flex-col gap-1">
              {steps.map((step) => (
                <StepRow
                  key={step.id}
                  step={step}
                  canChange={canChangeSteps && isSaved(step)}
                  canRemove={canChangeSteps}
                  problem={problemOf(step)}
                  change={change}
                />
              ))}
            </ul>
          </>
        )}
        {canChangeSteps && steps.length < mostSteps && (
          <NewStep
            failed={
              failed?.change.type === "addStep" ? failed.change.title : ""
            }
            problem={
              failed?.change.type === "addStep"
                ? taskProblem(failed.error)
                : null
            }
            change={change}
          />
        )}
      </CardContent>
    </Card>
  )
}

type FailedStep = { change: StepChange; error: Error }
/** Answers whether it was saved. */
type ChangeStep = (change: StepChange) => Promise<boolean>

function StepRow({
  step,
  canChange,
  canRemove,
  problem,
  change,
}: {
  step: TaskStep
  /** Not while it is still being added. */
  canChange: boolean
  /** Whether this person has the button at all. */
  canRemove: boolean
  problem: ReactNode
  change: ChangeStep
}) {
  const { isDone } = step
  const inputId = `step-${step.id}`

  return (
    <li className="flex flex-col">
      <div className="flex min-h-8 items-center gap-2">
        <Checkbox
          id={inputId}
          checked={isDone}
          disabled={!canChange}
          onCheckedChange={(checked) =>
            void change({ type: "tickStep", step: step.id, isDone: checked })
          }
        />
        <Label
          htmlFor={inputId}
          className={cn(
            "min-w-0 flex-1 leading-snug font-normal break-words",
            isDone && "text-muted-foreground line-through"
          )}
        >
          {step.title}
        </Label>
        {canRemove && (
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={`Remove step: ${step.title}`}
            disabled={!canChange}
            onClick={() => void change({ type: "removeStep", step: step.id })}
          >
            <XIcon />
          </Button>
        )}
      </div>
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
    </li>
  )
}

function NewStep({
  failed,
  problem,
  change,
}: {
  /** What could not be added, also if this form was gone meanwhile. */
  failed: string
  problem: ReactNode
  change: ChangeStep
}) {
  const [title, setTitle] = useState(failed)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!title.trim()) return
    const saved = change({ type: "addStep", title })
    setTitle("")
    if (!(await saved)) setTitle((next) => next || title)
  }

  return (
    <Form
      className="flex flex-col gap-1"
      onSubmit={(event) => void handleSubmit(event)}
    >
      <div className="flex gap-2">
        <Input
          aria-label="New step"
          placeholder="Add a step"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={longestTitle}
          autoComplete="off"
        />
        <Button type="submit" variant="outline">
          <PlusIcon />
          Add step
        </Button>
      </div>
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
    </Form>
  )
}
