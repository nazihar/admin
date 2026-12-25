import { useQuery } from "@tanstack/react-query"
import { Link } from "react-router"

import { ListCard } from "@/components/list-card"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { SettingsBreadcrumb } from "@/components/settings-breadcrumb"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/components/ui/item"
import { Skeleton } from "@/components/ui/skeleton"
import { usualTasksQuery } from "@/lib/api"
import { describeDays, taskDoerLabels } from "@/lib/checklist-words"
import { cn } from "@/lib/utils"
import {
  checklistKinds,
  type ChecklistKind,
  type UsualTask,
} from "../../shared/checklists"

const titles: Record<ChecklistKind, string> = {
  joining: "When someone joins",
  leaving: "When someone leaves",
}

export function UsualTasksPage() {
  const { data: tasks, error, refetch } = useQuery(usualTasksQuery)

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <SettingsBreadcrumb page="Joining and leaving" />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : tasks ? (
        checklistKinds.map((kind) => (
          <ListCard
            key={kind}
            title={titles[kind]}
            empty="No tasks yet."
            action={
              <Link
                to={`/settings/checklists/new/${kind}`}
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" })
                )}
              >
                Add task
              </Link>
            }
          >
            {tasks
              .filter((task) => task.kind === kind)
              .map((task) => (
                <TaskItem key={task.id} task={task} />
              ))}
          </ListCard>
        ))
      ) : (
        <Skeleton className="h-64" aria-label="Loading" />
      )}
    </div>
  )
}

function TaskItem({ task }: { task: UsualTask }) {
  return (
    <div role="listitem">
      <Item
        variant="outline"
        size="sm"
        render={<Link to={`/settings/checklists/${task.id}`} />}
      >
        <ItemContent className="min-w-0">
          <ItemTitle>{task.title}</ItemTitle>
          <ItemDescription>{describeDays(task)}</ItemDescription>
          <div className="text-sm text-muted-foreground">
            {task.person ? (
              <PersonName name={task.person.fullName} code={task.person.code} />
            ) : (
              taskDoerLabels[task.doer]
            )}
          </div>
        </ItemContent>
        {!task.active && (
          <ItemActions>
            <Badge variant="secondary">Off</Badge>
          </ItemActions>
        )}
      </Item>
    </div>
  )
}
