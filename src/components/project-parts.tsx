import { StatusBadge } from "@/components/status-badge"
import { Progress } from "@/components/ui/progress"
import { formatCount } from "@/lib/format"
import type { ProjectSummary } from "../../shared/projects"
import { officeToday } from "../../shared/today"

/**
 * Its end date has passed, and it isn't closed. Some tasks come after the day
 * that someone joins or leaves.
 */
const isLate = ({ endsOn, closedAt, kind }: ProjectBadges) =>
  !closedAt && kind === null && endsOn !== null && endsOn < officeToday()

type ProjectBadges = Pick<ProjectSummary, "endsOn" | "closedAt" | "kind">

export function ProjectStatusBadges({ project }: { project: ProjectBadges }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      <StatusBadge status={project.closedAt ? "closed" : "active"} />
      {isLate(project) && <StatusBadge status="overdue" />}
    </span>
  )
}

type Counts = Pick<ProjectSummary, "tasks">

/** How many of its tasks are done, and how many are late. */
export function ProgressWords({ tasks: { done, total, overdue } }: Counts) {
  if (total === 0) return "No tasks yet"
  return (
    <>
      {done} of {formatCount(total, "task", "tasks")} done
      {overdue > 0 && (
        <span className="text-destructive">, {overdue} overdue</span>
      )}
    </>
  )
}

export function ProjectProgress({ tasks }: Counts) {
  const { done, total } = tasks
  if (total === 0) return <ProgressWords tasks={tasks} />
  return (
    <Progress
      aria-label="Tasks done"
      value={(done / total) * 100}
      className="max-w-60 min-w-28 gap-1"
    >
      <span className="text-sm">
        <ProgressWords tasks={tasks} />
      </span>
    </Progress>
  )
}
