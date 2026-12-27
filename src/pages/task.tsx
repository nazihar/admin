import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { CheckIcon } from "lucide-react"
import { Link, Outlet } from "react-router"

import { AskDialog } from "@/components/ask-dialog"
import { Modal, useLeave } from "@/components/modal"
import { useTaskAddress } from "@/hooks/use-task-address"
import { DetailsSkeleton, Loading } from "@/components/skeletons"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { StatusBadge } from "@/components/status-badge"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Refused,
  checklistTaskQuery,
  useChangeChecklistTask,
  useRemoveChecklistTask,
} from "@/lib/api"
import { checklistKindLabels, taskStatus } from "@/lib/checklist-words"
import { formatDate, formatDay } from "@/lib/format"
import { buttonTones, statuses } from "@/lib/status"
import { cn } from "@/lib/utils"
import type { TaskDetails } from "../../shared/checklists"
import { officeToday } from "../../shared/today"

export function TaskPage() {
  const { id, parent } = useTaskAddress()
  const { data: task, error, refetch } = useQuery(checklistTaskQuery(id))

  return (
    <Modal title={task?.title ?? "Task"} parent={parent} isDetails>
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : task ? (
        <TaskCard task={task} />
      ) : (
        <Loading>
          <DetailsSkeleton />
        </Loading>
      )}
      <Outlet />
    </Modal>
  )
}

function problemWith(error: Error | null): string | null {
  if (!error) return null
  return error instanceof Refused
    ? "Someone may have already changed this. Reload the page to see."
    : "Not saved. Check your connection, then try again."
}

function TaskCard({ task }: { task: TaskDetails }) {
  const { employee, kind, date, isCancelled, doneAt, checklistId } = task
  const { mutate, error, isPending, reset } = useChangeChecklistTask(task.id)
  const { path } = useTaskAddress()
  const [isRemoving, setIsRemoving] = useState(false)
  const [asked, setAsked] = useState<"done" | "reopen">("done")
  const [isAsking, setIsAsking] = useState(false)
  const ask = (step: "done" | "reopen") => {
    setAsked(step)
    setIsAsking(true)
  }
  const stopAsking = () => {
    setIsAsking(false)
    reset()
  }
  const canChange = checklistId !== undefined && !doneAt

  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle>
          {checklistKindLabels[kind]}, {formatDate(date)}
        </CardTitle>
        <CardAction>
          <StatusBadge
            status={
              isCancelled && !doneAt
                ? "cancelled"
                : taskStatus(task, officeToday())
            }
          />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        {task.details && (
          <p className="break-words whitespace-pre-line">{task.details}</p>
        )}
        <dl className="grid gap-4 sm:grid-cols-2">
          <div className="min-w-0">
            <dt className="text-xs text-muted-foreground">About</dt>
            <dd className="mt-1">
              <Link
                to={`/employees/${employee.code}`}
                className="hover:underline"
              >
                <PersonName name={employee.fullName} code={employee.code} />
              </Link>
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-muted-foreground">Who does it</dt>
            <dd className="mt-1">
              {task.assignee ? (
                <PersonName
                  name={task.assignee.fullName}
                  code={task.assignee.code}
                />
              ) : (
                "HR"
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Do it by</dt>
            <dd>{formatDate(task.dueOn)}</dd>
          </div>
          {doneAt && (
            <div className="min-w-0">
              <dt className="text-xs text-muted-foreground">
                Done on {formatDay(doneAt)} by
              </dt>
              <dd className="mt-1">
                {task.doneBy && <PersonName {...task.doneBy} />}
              </dd>
            </div>
          )}
        </dl>
      </CardContent>
      {!isCancelled && (
        <CardFooter className="flex-wrap justify-end gap-2">
          {canChange && (
            <>
              <Button variant="outline" onClick={() => setIsRemoving(true)}>
                Remove
              </Button>
              <Link
                to={`${path}/edit`}
                className={cn(buttonVariants({ variant: "outline" }))}
              >
                Edit
              </Link>
            </>
          )}
          {doneAt ? (
            <Button variant="outline" onClick={() => ask("reopen")}>
              Not done yet
            </Button>
          ) : (
            <Button
              className={buttonTones[statuses.done.tone]}
              onClick={() => ask("done")}
            >
              <CheckIcon />
              Mark as done
            </Button>
          )}
        </CardFooter>
      )}

      <AskDialog
        isOpen={isAsking}
        close={stopAsking}
        title={
          asked === "done" ? "Mark this task as done?" : "Open this task again?"
        }
        yes={asked === "done" ? "Mark as done" : "Not done yet"}
        tone={(asked === "done" ? statuses.done : statuses.todo).tone}
        problem={problemWith(error)}
        isPending={isPending}
        onYes={() => mutate({ type: asked }, { onSuccess: stopAsking })}
      >
        {asked === "done"
          ? "Your name and today's date are saved with it."
          : "It goes back to the tasks that still have to be done."}
      </AskDialog>
      <Dialog open={isRemoving} onOpenChange={setIsRemoving}>
        <DialogContent>
          <RemoveTask
            id={task.id}
            checklistId={checklistId}
            close={() => setIsRemoving(false)}
          />
        </DialogContent>
      </Dialog>
    </Card>
  )
}

function RemoveTask({
  id,
  checklistId,
  close,
}: {
  id: string
  checklistId: string | undefined
  close: () => void
}) {
  const leave = useLeave()
  const { mutate, error, isPending } = useRemoveChecklistTask(id)

  return (
    <>
      <DialogHeader>
        <DialogTitle>Remove this task?</DialogTitle>
        <DialogDescription>
          It goes away from this checklist only. The usual tasks stay the same.
        </DialogDescription>
      </DialogHeader>
      <p role="alert" className="text-sm text-destructive">
        {problemWith(error)}
      </p>
      <DialogFooter>
        <Button variant="outline" onClick={close}>
          Keep it
        </Button>
        <Button
          variant="destructive"
          disabled={isPending}
          onClick={() =>
            mutate(undefined, {
              onSuccess: () => leave(`/checklists/${checklistId}`),
            })
          }
        >
          Remove task
        </Button>
      </DialogFooter>
    </>
  )
}
