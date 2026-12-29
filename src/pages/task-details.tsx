import { useEffect, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { PencilIcon, UserPlusIcon } from "lucide-react"
import { Link, useParams } from "react-router"

import type { Parent } from "@/components/breadcrumbs"
import { AttachedFilesCard } from "@/components/attached-files-card"
import { CommentForm } from "@/components/comment-form"
import { LinkedText } from "@/components/linked-text"
import { LoadProblem } from "@/components/load-problem"
import { useLeave } from "@/components/modal"
import { PageHeader } from "@/components/page-header"
import { PersonName } from "@/components/person"
import { DetailsSkeleton, ListSkeleton, Loading } from "@/components/skeletons"
import {
  HandBackButton,
  TakeButton,
  TaskSteps,
} from "@/components/task-actions"
import { StatusBadge } from "@/components/status-badge"
import { dueWords, TaskDoer, TaskStatusBadges } from "@/components/task-parts"
import { TaskStepsCard } from "@/components/task-steps-card"
import { WaitingButton } from "@/components/waiting-button"
import { buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { useTasksPlace } from "@/hooks/use-tasks-place"
import { formatDay, formatMoment } from "@/lib/format"
import { taskQuery, useChangeTask } from "@/lib/task-api"
import { isSaved } from "@/lib/task-at-once"
import {
  describeTaskEvent,
  taskProblem,
  taskRepeatLabels,
} from "@/lib/task-words"
import { hasRareStep, hasUsualStep } from "@/lib/task-steps"
import { cn } from "@/lib/utils"
import type { TaskDetails } from "../../shared/tasks"

/** Everything about one task, on a page of its own. */
export function TaskDetailsPage() {
  const { id = "" } = useParams()
  // A comment that isn't sent yet never moves along to another task.
  return <TaskPage key={id} id={id} />
}

function TaskPage({ id }: { id: string }) {
  const { data: task, error, refetch } = useQuery(taskQuery(id))
  const { mutate } = useChangeTask(id)
  const { pathOf } = useTasksPlace()
  const isNews = !!task?.news
  // Not a comment that is still being sent.
  const lastEvent = task?.events.findLast(isSaved)?.id

  // Whoever opens it has seen it, so it isn't new anymore.
  useEffect(() => {
    if (isNews && lastEvent) mutate({ type: "seen", event: lastEvent })
  }, [isNews, lastEvent, mutate])

  return (
    <>
      <PageHeader
        parents={useParents(task)}
        page={task?.title ?? "Task"}
        kind="Task"
        actions={
          (task?.canEdit || (task && hasRareStep(task))) && (
            <>
              {task.canEdit && (
                <Link
                  to={pathOf(task.id, "edit")}
                  className={cn(buttonVariants({ variant: "outline" }))}
                >
                  <PencilIcon />
                  Edit
                </Link>
              )}
              <TaskSteps task={task} which="rare" />
            </>
          )
        }
        main={
          task &&
          (task.canTake || hasUsualStep(task)) && (
            <>
              {task.canTake && <TakeButton task={task} />}
              <TaskSteps task={task} which="usual" />
            </>
          )
        }
        isLoading={!task && !error}
      />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : (
        // On a phone, the status and the date come first.
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          {task ? (
            <>
              <Facts task={task} />
              <div className="flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-1">
                {task.details && (
                  <Card role="group" aria-label="Details">
                    <CardHeader className="border-b">
                      <CardTitle>Details</CardTitle>
                    </CardHeader>
                    <CardContent className="text-sm">
                      <LinkedText text={task.details} />
                    </CardContent>
                  </Card>
                )}
                <TaskStepsCard task={task} />
                <AttachedFilesCard place="task" id={task.id} />
                <History task={task} />
              </div>
            </>
          ) : (
            <>
              <Loading className="lg:col-start-2">
                <DetailsSkeleton title="About this task" rows={6} />
              </Loading>
              <Loading className="flex flex-col gap-4 lg:col-start-1 lg:row-start-1">
                <ListSkeleton title="Steps" />
                <ListSkeleton title="Comments and history" withAvatar />
              </Loading>
            </>
          )}
        </div>
      )}
    </>
  )
}

/** The list it was opened from. */
function useParents(task: TaskDetails | undefined): Parent[] {
  const { list, isTeam, projectId } = useTasksPlace()
  if (!projectId) {
    return [{ to: list, label: isTeam ? "Team tasks" : "My tasks" }]
  }
  return [
    { to: "/projects", label: "Projects" },
    { to: list, label: task?.project?.name ?? "Project" },
  ]
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col items-start gap-1 break-words">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="max-w-full">{children}</dd>
    </div>
  )
}

/** Beside the task on a computer: where it stands, and whose it is. */
function Facts({ task }: { task: TaskDetails }) {
  const leave = useLeave()
  const { list, pathOf } = useTasksPlace()
  const { id, project, canAssign, canHandBack } = task

  return (
    <Card
      role="group"
      aria-label="About this task"
      className="lg:col-start-2 lg:row-start-1"
    >
      <CardHeader className="border-b">
        <CardTitle>About this task</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        <dl className="grid grid-cols-2 gap-4 lg:grid-cols-1">
          <Detail label="Status">
            <TaskStatusBadges task={task} />
          </Detail>
          <Detail label="Priority">
            <StatusBadge status={task.priority} />
          </Detail>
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
          {project && (
            <Detail label="Project">
              {project.canOpen ? (
                <Link to={`/projects/${project.id}`} className="underline">
                  {project.name}
                </Link>
              ) : (
                project.name
              )}
            </Detail>
          )}
          {task.followers.length > 0 && (
            <div className="col-span-full">
              <Detail label="Following">
                <span className="flex flex-wrap gap-x-4 gap-y-2">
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
      {(canAssign || canHandBack) && (
        <CardFooter className="flex-wrap gap-2">
          {canAssign && (
            <Link
              to={pathOf(id, "assign")}
              className={cn(buttonVariants({ variant: "outline" }))}
            >
              <UserPlusIcon />
              Give to someone else
            </Link>
          )}
          {canHandBack && <HandBackButton id={id} onDone={() => leave(list)} />}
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
      <WaitingButton
        variant="outline"
        size="sm"
        isWaiting={isPending}
        onClick={() =>
          // Most people don't see the task anymore after this.
          mutate({ type: "unfollow" }, { onSuccess: () => leave(list) })
        }
      >
        Stop following
      </WaitingButton>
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
