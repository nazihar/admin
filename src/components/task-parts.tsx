import { PersonName } from "@/components/person"
import { StatusBadge } from "@/components/status-badge"
import { Badge } from "@/components/ui/badge"
import { useTasksPlace } from "@/hooks/use-tasks-place"
import { formatDate } from "@/lib/format"
import { taskStatus } from "@/lib/status"
import {
  isOverdue,
  taskPriorityLabels,
  taskRepeatLabels,
  taskTeamLabels,
} from "@/lib/task-words"
import type { TaskSummary } from "../../shared/tasks"
import { officeToday } from "../../shared/today"

/** Only what is more than normal stands out. */
export function PriorityBadge({ priority }: Pick<TaskSummary, "priority">) {
  if (priority === "normal") return null
  return (
    <Badge variant={priority === "urgent" ? "destructive" : "outline"}>
      {taskPriorityLabels[priority]}
    </Badge>
  )
}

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

/** The title, and under it what else helps to recognize the task. */
export function TaskTitle({
  task,
  hasPriority = true,
}: {
  task: TaskSummary
  /** Off where the priority has a place of its own. */
  hasPriority?: boolean
}) {
  const { title, priority, isPrivate, repeats, steps, news, project } = task
  const { projectId } = useTasksPlace()
  const more = [
    project && project.id !== projectId && project.name,
    steps.total > 0 && `${steps.done} of ${steps.total} steps done`,
    repeats && taskRepeatLabels[repeats],
    isPrivate && "Private",
  ].filter(Boolean)

  return (
    <>
      <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="min-w-0 break-words">{title}</span>
        {news && <StatusBadge status="new" />}
        {hasPriority && <PriorityBadge priority={priority} />}
      </span>
      {more.length > 0 && (
        <span className="block font-normal break-words text-muted-foreground">
          {more.join(", ")}
        </span>
      )}
    </>
  )
}
