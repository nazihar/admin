import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { CheckIcon } from "lucide-react"
import { Link, useNavigate, useParams } from "react-router"

import { ChecklistBreadcrumb } from "@/components/checklist-breadcrumb"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { StatusBadge } from "@/components/status-badge"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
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
import { Skeleton } from "@/components/ui/skeleton"
import { Refused, taskQuery, useChangeTask, useRemoveTask } from "@/lib/api"
import { checklistKindLabels, taskStatus } from "@/lib/checklist-words"
import { formatDate, formatDay } from "@/lib/format"
import { buttonTones, statuses } from "@/lib/status"
import { cn } from "@/lib/utils"
import type { TaskDetails } from "../../shared/checklists"
import { officeToday } from "../../shared/today"

export function TaskPage() {
  const { id = "" } = useParams()
  const { data: task, error, refetch } = useQuery(taskQuery(id))

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      {task?.checklistId ? (
        <ChecklistBreadcrumb
          page={task.title}
          checklist={{ id: task.checklistId, name: task.employee.fullName }}
        />
      ) : (
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink render={<Link to="/" />}>Home</BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>{task?.title ?? "Task"}</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      )}
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : task ? (
        <TaskCard task={task} />
      ) : (
        <Skeleton className="h-64" aria-label="Loading" />
      )}
    </div>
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
  const { mutate, error, isPending } = useChangeTask(task.id)
  const [isRemoving, setIsRemoving] = useState(false)
  const canChange = checklistId !== undefined && !doneAt

  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle>{task.title}</CardTitle>
        <CardDescription>
          {checklistKindLabels[kind]}, {formatDate(date)}
        </CardDescription>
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
                {task.doneBy && <PersonName name={task.doneBy} code={null} />}
              </dd>
            </div>
          )}
        </dl>
      </CardContent>
      {!isCancelled && (
        <CardFooter className="flex-wrap justify-end gap-2">
          <p role="alert" className="text-sm text-destructive">
            {!isRemoving && problemWith(error)}
          </p>
          {canChange && (
            <>
              <Button variant="outline" onClick={() => setIsRemoving(true)}>
                Remove
              </Button>
              <Link
                to={`/tasks/${task.id}/edit`}
                className={cn(buttonVariants({ variant: "outline" }))}
              >
                Edit
              </Link>
            </>
          )}
          {doneAt ? (
            <Button
              variant="outline"
              disabled={isPending}
              onClick={() => mutate({ type: "reopen" })}
            >
              Not done yet
            </Button>
          ) : (
            <Button
              className={buttonTones[statuses.done.tone]}
              disabled={isPending}
              onClick={() => mutate({ type: "done" })}
            >
              <CheckIcon />
              Mark as done
            </Button>
          )}
        </CardFooter>
      )}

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
  const navigate = useNavigate()
  const { mutate, error, isPending } = useRemoveTask(id)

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
              onSuccess: () => void navigate(`/checklists/${checklistId}`),
            })
          }
        >
          Remove task
        </Button>
      </DialogFooter>
    </>
  )
}
