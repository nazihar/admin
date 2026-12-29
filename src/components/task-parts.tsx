import { PersonName } from "@/components/person"
import { StatusBadge } from "@/components/status-badge"
import { useTasksPlace } from "@/hooks/use-tasks-place"
import { formatDate } from "@/lib/format"
import { taskStatus } from "@/lib/status"
import { isOverdue, taskRepeatLabels, taskTeamLabels } from "@/lib/task-words"
import type { TaskSummary } from "../../shared/tasks"
import { officeToday } from "../../shared/today"

/** The status, and that it is late. */
export function TaskStatusBadges({
  task,
}: {
  task: Pick<TaskSummary, "status" | "dueOn">
}) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      <StatusBadge status={taskStatus[task.status]} />
      {isOverdue(task, officeToday()) && <StatusBadge status="overdue" />}
    </span>
  )
}

/** Who does it, or the team that it waits for. */
export function TaskDoer({
  task: { assignee, team },
}: {
  task: Pick<TaskSummary, "assignee" | "team">
}) {
  if (assignee) {
    return <PersonName name={assignee.fullName} code={assignee.code} />
  }
  return team && taskTeamLabels[team]
}

export const dueWords = ({ dueOn }: Pick<TaskSummary, "dueOn">) =>
  dueOn ? formatDate(dueOn) : "No date"

/** What else helps to recognize the task, if anything. */
export const moreAbout = (
  { project, steps, repeats, isPrivate }: TaskSummary,
  /** The project whose page this is. */
  openProject: string | undefined
): string =>
  [
    project && project.id !== openProject && project.name,
    steps.total > 0 && `${steps.done} of ${steps.total} steps done`,
    repeats && taskRepeatLabels[repeats],
    isPrivate && "Private",
  ]
    .filter(Boolean)
    .join(", ")

/** The title, and under it what else helps to recognize the task. */
export function TaskTitle({
  task,
  hasPriority = true,
}: {
  task: TaskSummary
  /** Off where the priority has a place of its own. */
  hasPriority?: boolean
}) {
  const { title, priority, news } = task
  const { projectId } = useTasksPlace()
  const more = moreAbout(task, projectId)

  return (
    <>
      <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="min-w-0 break-words">{title}</span>
        {news && <StatusBadge status="new" />}
        {hasPriority && <StatusBadge status={priority} />}
      </span>
      {more && (
        <span className="block font-normal break-words text-muted-foreground">
          {more}
        </span>
      )}
    </>
  )
}
