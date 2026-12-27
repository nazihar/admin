import { PersonItem } from "@/components/person-item"
import { StatusBadge } from "@/components/status-badge"
import { checklistKindLabels, taskStatus } from "@/lib/checklist-words"
import { formatDate } from "@/lib/format"
import type { WaitingTask } from "../../shared/checklists"
import { officeToday } from "../../shared/today"

/** A task about someone who joins or leaves. The whole row opens it. */
export function WaitingChecklistTaskItem({ task }: { task: WaitingTask }) {
  const { id, title, dueOn, employee, kind } = task

  return (
    <PersonItem
      name={employee.fullName}
      code={employee.code}
      to={`/checklist-tasks/${id}`}
      description={
        <>
          {title}
          <br />
          {checklistKindLabels[kind]}, by {formatDate(dueOn)}
        </>
      }
      badge={<StatusBadge status={taskStatus(task, officeToday())} />}
    />
  )
}
