import { SquareCheckBigIcon } from "lucide-react"
import { Link } from "react-router"

import { StatusBadge } from "@/components/status-badge"
import { TaskStatusBadges } from "@/components/task-parts"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { whyWaiting } from "@/lib/task-words"
import type { TaskSummary } from "../../shared/tasks"
import { officeToday } from "../../shared/today"

/** A task under the bell or on the home page, and why it is there. */
export function WaitingTaskItem({ task }: { task: TaskSummary }) {
  return (
    <div role="listitem">
      <Item
        variant="outline"
        size="sm"
        render={<Link to={`/tasks/${task.id}`} />}
      >
        <ItemMedia variant="icon">
          <SquareCheckBigIcon />
        </ItemMedia>
        <ItemContent className="min-w-0">
          <ItemTitle className="line-clamp-none break-words">
            {task.title}
          </ItemTitle>
          <ItemDescription className="line-clamp-none">
            {whyWaiting(task, officeToday())}
            {!task.isGiver && `, from ${task.giver.name}`}
            {task.project && (
              <>
                <br />
                {task.project.name}
              </>
            )}
          </ItemDescription>
        </ItemContent>
        <ItemActions className="flex-col items-end gap-1">
          <TaskStatusBadges task={task} />
          <StatusBadge status={task.priority} />
        </ItemActions>
      </Item>
    </div>
  )
}
