import { useQuery } from "@tanstack/react-query"
import { Link } from "react-router"

import { ListCard } from "@/components/list-card"
import { LoadProblem } from "@/components/load-problem"
import { PersonItem } from "@/components/person-item"
import { StatusBadge } from "@/components/status-badge"
import { buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { checklistsQuery } from "@/lib/api"
import { checklistKindLabels, checklistStatus } from "@/lib/checklist-words"
import { formatDate } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { ChecklistSummary } from "../../shared/checklists"

/** HR's view of everyone who joins or leaves. */
export function ChecklistsPage() {
  const { data, error, refetch } = useQuery(checklistsQuery)

  if (error) return <LoadProblem error={error} retry={refetch} />
  if (!data) return <Skeleton className="h-64 max-w-3xl" aria-label="Loading" />
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <ListCard
        title="In progress"
        empty="Nobody is joining or leaving right now."
        action={
          <Link
            to="/checklists/new"
            className={cn(buttonVariants({ size: "sm" }))}
          >
            Start checklist
          </Link>
        }
      >
        {data.open.map((checklist) => (
          <ChecklistItem key={checklist.id} checklist={checklist} />
        ))}
      </ListCard>
      {data.notStarted.length > 0 && (
        <ListCard title="Not started yet" empty="">
          {data.notStarted.map(({ employee, kind, date }) => (
            <PersonItem
              key={`${employee.code} ${kind}`}
              name={employee.fullName}
              code={employee.code}
              to={`/checklists/new?${new URLSearchParams({ person: employee.code, kind, date })}`}
              description={`${checklistKindLabels[kind]}, ${formatDate(date)}`}
            />
          ))}
        </ListCard>
      )}
      {data.closed.length > 0 && (
        <ListCard title="Finished" empty="">
          {data.closed.map((checklist) => (
            <ChecklistItem key={checklist.id} checklist={checklist} />
          ))}
        </ListCard>
      )}
    </div>
  )
}

function ChecklistItem({ checklist }: { checklist: ChecklistSummary }) {
  const { id, employee, kind, date, done, total } = checklist

  return (
    <PersonItem
      name={employee.fullName}
      code={employee.code}
      to={`/checklists/${id}`}
      description={
        <>
          {checklistKindLabels[kind]}, {formatDate(date)}
          <br />
          {done} of {total} tasks done
        </>
      }
      badge={<StatusBadge status={checklistStatus(checklist)} />}
    />
  )
}
