import { useQuery } from "@tanstack/react-query"
import { PlusIcon } from "lucide-react"
import { Link } from "react-router"

import { PageHeader } from "@/components/page-header"
import { CardColumns } from "@/components/card-columns"
import { ListSkeleton, Loading } from "@/components/skeletons"
import { ListCard } from "@/components/list-card"
import { LoadProblem } from "@/components/load-problem"
import { PersonItem } from "@/components/person-item"
import { StatusBadge } from "@/components/status-badge"
import { buttonVariants } from "@/components/ui/button"
import { checklistsQuery } from "@/lib/api"
import { checklistKindLabels, checklistStatus } from "@/lib/checklist-words"
import { formatDate } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { ChecklistSummary } from "../../shared/checklists"

/** HR's view of everyone who joins or leaves. */
export function ChecklistsPage() {
  const { data, error, refetch } = useQuery(checklistsQuery)

  return (
    <>
      <PageHeader
        page="Checklists"
        actions={
          !error && (
            <Link to="/checklists/new" className={cn(buttonVariants())}>
              <PlusIcon />
              Start checklist
            </Link>
          )
        }
      />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : data ? (
        <>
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
          <CardColumns>
            <ListCard
              title="In progress"
              empty="Nobody is joining or leaving right now."
            >
              {data.open.map((checklist) => (
                <ChecklistItem key={checklist.id} checklist={checklist} />
              ))}
            </ListCard>
            <ListCard title="Finished" empty="Finished checklists appear here.">
              {data.closed.map((checklist) => (
                <ChecklistItem key={checklist.id} checklist={checklist} />
              ))}
            </ListCard>
          </CardColumns>
        </>
      ) : (
        <Loading className="grid items-start gap-4 @2xl:grid-cols-2">
          <ListSkeleton title="In progress" withAvatar />
          <ListSkeleton title="Finished" withAvatar />
        </Loading>
      )}
    </>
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
