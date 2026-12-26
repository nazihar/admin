import { useQuery } from "@tanstack/react-query"
import { Link } from "react-router"

import { ListSkeleton, Loading } from "@/components/skeletons"
import { CardColumns } from "@/components/card-columns"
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
    <div className="flex flex-col gap-4">
      <SettingsBreadcrumb page="Joining and leaving" />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : tasks ? (
        <CardColumns>
          {checklistKinds.map((kind) => (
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
          ))}
        </CardColumns>
      ) : (
        <Loading className="grid items-start gap-4 @2xl:grid-cols-2">
          {checklistKinds.map((kind) => (
            <ListSkeleton key={kind} title={titles[kind]} rows={5} />
          ))}
        </Loading>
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
