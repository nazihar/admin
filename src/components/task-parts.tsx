import { ListTodoIcon, LockIcon } from "lucide-react"

import { PersonName } from "@/components/person"
import { StatusBadge } from "@/components/status-badge"
import { Badge } from "@/components/ui/badge"
import { formatDate } from "@/lib/format"
import { taskStatus } from "@/lib/status"
import { isOverdue, taskPriorityLabels, taskTeamLabels } from "@/lib/task-words"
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

/** The title with what else matters at a glance. */
export function TaskTitle({ task }: { task: TaskSummary }) {
  const { title, priority, isPrivate, steps, news } = task
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="min-w-0 break-words">{title}</span>
      {news && <StatusBadge status="new" />}
      <PriorityBadge priority={priority} />
      {steps.total > 0 && (
        <span className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground">
          <ListTodoIcon aria-hidden="true" className="size-3.5" />
          <span className="sr-only">Steps done:</span>
          {steps.done} of {steps.total}
        </span>
      )}
      {isPrivate && (
        <LockIcon
          aria-label="Only you can see this"
          className="size-3.5 text-muted-foreground"
        />
      )}
    </span>
  )
}
