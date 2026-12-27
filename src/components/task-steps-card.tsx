import { useState, type FormEvent } from "react"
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
  const done = steps.filter(({ isDone }) => isDone).length
  if (steps.length === 0 && !canChangeSteps) return null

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
                  taskId={id}
                  step={step}
                  canChange={canChangeSteps}
                />
              ))}
            </ul>
          </>
        )}
        {canChangeSteps && steps.length < mostSteps && <NewStep taskId={id} />}
      </CardContent>
    </Card>
  )
}

function StepRow({
  taskId,
  step,
  canChange,
}: {
  taskId: string
  step: TaskStep
  canChange: boolean
}) {
  const { mutate, error, isPending, variables } = useChangeTask(taskId)
  // Shows the tick at once, and takes it back if it could not be saved.
  const isDone =
    isPending && variables.type === "tickStep" ? variables.isDone : step.isDone
  const inputId = `step-${step.id}`

  return (
    <li className="flex flex-col">
      <div className="flex min-h-8 items-center gap-2">
        <Checkbox
          id={inputId}
          checked={isDone}
          disabled={!canChange}
          onCheckedChange={(checked) =>
            mutate({ type: "tickStep", step: step.id, isDone: checked })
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
        {canChange && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Remove step: ${step.title}`}
            disabled={isPending}
            onClick={() => mutate({ type: "removeStep", step: step.id })}
          >
            <XIcon />
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {taskProblem(error)}
        </p>
      )}
    </li>
  )
}

function NewStep({ taskId }: { taskId: string }) {
  const { mutate, error, isPending } = useChangeTask(taskId)
  const [title, setTitle] = useState("")

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!title.trim()) return
    mutate({ type: "addStep", title }, { onSuccess: () => setTitle("") })
  }

  return (
    <Form className="flex flex-col gap-1" onSubmit={handleSubmit}>
      <div className="flex gap-2">
        <Input
          aria-label="New step"
          placeholder="Such as: ask for two prices"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={longestTitle}
          autoComplete="off"
        />
        <Button type="submit" variant="outline" disabled={isPending}>
          <PlusIcon />
          Add step
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {taskProblem(error)}
        </p>
      )}
    </Form>
  )
}
