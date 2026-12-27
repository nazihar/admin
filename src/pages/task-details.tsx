import { useEffect, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { PencilIcon, UserPlusIcon } from "lucide-react"
import { Link, Outlet, useParams } from "react-router"

import { CommentForm } from "@/components/comment-form"
import { LinkedText } from "@/components/linked-text"
import { LoadProblem } from "@/components/load-problem"
import { Modal, useLeave } from "@/components/modal"
import { PersonName } from "@/components/person"
import { DetailsSkeleton, Loading } from "@/components/skeletons"
import {
  HandBackButton,
  TakeButton,
  TaskSteps,
} from "@/components/task-actions"
import {
  dueWords,
  PriorityBadge,
  TaskDoer,
  TaskStatusBadges,
} from "@/components/task-parts"
import { TaskStepsCard } from "@/components/task-steps-card"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { useTasksPlace } from "@/hooks/use-tasks-place"
import { formatDay, formatMoment } from "@/lib/format"
import { taskQuery, useChangeTask } from "@/lib/task-api"
import {
  describeTaskEvent,
  taskProblem,
  taskRepeatLabels,
} from "@/lib/task-words"
import type { TaskDetails } from "../../shared/tasks"

/** One task, over the list it was opened from. */
export function TaskDetailsPage() {
  const { id = "" } = useParams()
  const { list } = useTasksPlace()
  const { data: task, error, refetch } = useQuery(taskQuery(id))
  const { mutate } = useChangeTask(id)
  const isNews = !!task?.news
  const lastEvent = task?.events.at(-1)?.id

  // Whoever opens it has seen it, so the bell stops counting it.
  useEffect(() => {
    if (isNews && lastEvent) mutate({ type: "seen", event: lastEvent })
  }, [isNews, lastEvent, mutate])

  return (
    <Modal title={task?.title ?? "Task"} parent={list} isDetails>
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : task ? (
        // Without this, a low drawer would squeeze the cards.
        <div className="flex flex-col gap-4">
          <TaskCard task={task} />
          <TaskStepsCard task={task} />
          <History task={task} />
        </div>
      ) : (
        <Loading>
          <DetailsSkeleton />
        </Loading>
      )}
      <Outlet />
    </Modal>
  )
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 break-words">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

function TaskCard({ task }: { task: TaskDetails }) {
  const leave = useLeave()
  const { list, pathOf, projectId } = useTasksPlace()
  const { id, project, canEdit, canAssign, canHandBack, canTake, moves } = task
  const hasFooter =
    canEdit || canAssign || canHandBack || canTake || moves.length > 0

  return (
    <Card role="group" aria-label="Task">
      <CardHeader className="border-b">
        <CardTitle className="flex flex-wrap items-center gap-2">
          <TaskStatusBadges task={task} />
          <PriorityBadge priority={task.priority} />
        </CardTitle>
        {canEdit && (
          <CardAction>
            <Link
              to={pathOf(id, "edit")}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              <PencilIcon />
              Edit
            </Link>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        {task.details && <LinkedText text={task.details} />}
        <dl className="grid grid-cols-2 gap-4">
          <Detail label="Responsible">
            <TaskDoer task={task} />
          </Detail>
          <Detail label="From">
            <PersonName {...task.giver} />
          </Detail>
          <Detail label="Due">{dueWords(task)}</Detail>
          <Detail label="Given on">{formatDay(task.createdAt)}</Detail>
          {task.repeats && (
            <Detail label="Repeats">{taskRepeatLabels[task.repeats]}</Detail>
          )}
          {project && project.id !== projectId && (
            <div className="col-span-2">
              <Detail label="Project">
                {project.canOpen ? (
                  <Link to={`/projects/${project.id}`} className="underline">
                    {project.name}
                  </Link>
                ) : (
                  project.name
                )}
              </Detail>
            </div>
          )}
          {task.followers.length > 0 && (
            <div className="col-span-2">
              <Detail label="Following">
                <span className="mt-1 flex flex-wrap gap-x-4 gap-y-2">
                  {task.followers.map(({ code, fullName }) => (
                    <PersonName key={code} name={fullName} code={code} />
                  ))}
                </span>
              </Detail>
            </div>
          )}
        </dl>
        {task.needsCheck && (
          <p className="text-muted-foreground">
            {task.isGiver ? "You check" : `${task.giver.name} checks`} this
            before it is done.
          </p>
        )}
        {task.isPrivate && (
          <p className="text-muted-foreground">
            {task.isMine && task.followers.length === 0
              ? "Only you can see this."
              : `Only ${task.isMine ? "you" : task.giver.name} and the people who follow it can see this.`}
          </p>
        )}
        {task.canUnfollow && <Unfollow id={id} />}
      </CardContent>
      {hasFooter && (
        <CardFooter className="flex-wrap justify-end gap-2">
          {canAssign && (
            <Link
              to={pathOf(id, "assign")}
              className={buttonVariants({ variant: "outline" })}
            >
              <UserPlusIcon />
              Give to someone else
            </Link>
          )}
          {canHandBack && <HandBackButton id={id} onDone={() => leave(list)} />}
          {canTake && <TakeButton task={task} />}
          <TaskSteps task={task} />
        </CardFooter>
      )}
    </Card>
  )
}

function Unfollow({ id }: { id: string }) {
  const leave = useLeave()
  const { list } = useTasksPlace()
  const { mutate, error, isPending } = useChangeTask(id)
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        disabled={isPending}
        onClick={() =>
          // Most people don't see the task anymore after this.
          mutate({ type: "unfollow" }, { onSuccess: () => leave(list) })
        }
      >
        Stop following
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {taskProblem(error)}
        </p>
      )}
    </div>
  )
}

/** What happened so far, and what people wrote. */
function History({ task }: { task: TaskDetails }) {
  return (
    <Card role="group" aria-label="Comments and history">
      <CardHeader className="border-b">
        <CardTitle>Comments and history</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        <ol className="flex flex-col gap-4">
          {task.events.map((event) => {
            const words = describeTaskEvent(event)
            return (
              <li key={event.id} className="flex min-w-0 flex-col gap-1">
                <PersonName {...event.by} />
                <span className="text-xs text-muted-foreground">
                  {words && `${words}, `}
                  {formatMoment(event.at)}
                </span>
                {event.message && <LinkedText text={event.message} />}
              </li>
            )
          })}
        </ol>
        {task.canComment && <CommentForm id={task.id} />}
      </CardContent>
    </Card>
  )
}
