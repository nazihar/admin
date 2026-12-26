import { useQuery } from "@tanstack/react-query"
import { Link } from "react-router"

import type { Column } from "@/components/data-table"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { RowCard } from "@/components/row-card"
import { SettingsHeader } from "@/components/settings-header"
import { StatusBadge } from "@/components/status-badge"
import { TableSection } from "@/components/table-section"
import { buttonVariants } from "@/components/ui/button"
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

const Doer = ({ task: { person, doer } }: { task: UsualTask }) =>
  person ? (
    <PersonName name={person.fullName} code={person.code} />
  ) : (
    taskDoerLabels[doer]
  )

const columns: Column<UsualTask>[] = [
  { title: "Task", isLink: true, isLong: true, cell: ({ title }) => title },
  { title: "When", from: "medium", cell: describeDays },
  { title: "Who does it", cell: (task) => <Doer task={task} /> },
  {
    title: "Status",
    cell: ({ active }) => <StatusBadge status={active ? "on" : "off"} />,
  },
]

export function UsualTasksPage() {
  const { data: tasks, error, refetch } = useQuery(usualTasksQuery)

  return (
    <div className="flex flex-col gap-4">
      <SettingsHeader page="Joining and leaving" />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : (
        checklistKinds.map((kind) => (
          <TableSection
            key={kind}
            title={titles[kind]}
            empty="No tasks yet"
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
            columns={columns}
            rows={tasks?.filter((task) => task.kind === kind)}
            keyOf={({ id }) => id}
            linkTo={({ id }) => `/settings/checklists/${id}`}
            card={(task) => (
              <RowCard
                to={`/settings/checklists/${task.id}`}
                title={task.title}
                description={
                  <>
                    {describeDays(task)}
                    <br />
                    <Doer task={task} />
                  </>
                }
                badge={!task.active && <StatusBadge status="off" />}
              />
            )}
          />
        ))
      )}
    </div>
  )
}
