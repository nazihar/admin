import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { PlusIcon, XIcon } from "lucide-react"
import { Link } from "react-router"

import { ResetFilters } from "@/components/empty-state"
import { DataTable, type Column } from "@/components/data-table"
import { FacetedFilter } from "@/components/faceted-filter"
import { ListCount } from "@/components/list-count"
import { LoadProblem } from "@/components/load-problem"
import { PageHeader } from "@/components/page-header"
import { PersonName } from "@/components/person"
import { PersonItem } from "@/components/person-item"
import { StatusBadge } from "@/components/status-badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { checklistsQuery } from "@/lib/api"
import { checklistKindLabels, checklistStatus } from "@/lib/checklist-words"
import { formatDate } from "@/lib/format"
import { badgeTones, statuses, type Status } from "@/lib/status"
import { cn } from "@/lib/utils"
import {
  checklistKinds,
  type ChecklistKind,
  type Checklists,
  type ChecklistSummary,
} from "../../shared/checklists"
import type { PersonLink } from "../../shared/employees"

type Row = {
  employee: PersonLink
  kind: ChecklistKind
  date: string
  status: Status
  /** The checklist, or the form to start it. */
  to: string
  progress: string | null
}

const rowOf = (checklist: ChecklistSummary): Row => ({
  ...checklist,
  status: checklistStatus(checklist),
  to: `/checklists/${checklist.id}`,
  progress: `${checklist.done} of ${checklist.total}`,
})

/** What HR has to start comes first, and what is finished comes last. */
const rowsOf = ({ notStarted, open, closed }: Checklists): Row[] => [
  ...notStarted.map((one) => ({
    ...one,
    status: "notStarted" as const,
    to: `/checklists/new?${new URLSearchParams({ person: one.employee.code, kind: one.kind, date: one.date })}`,
    progress: null,
  })),
  ...open.map(rowOf),
  ...closed.map(rowOf),
]

const columns: Column<Row>[] = [
  {
    title: "Employee",
    isLink: true,
    cell: ({ employee }) => (
      <PersonName name={employee.fullName} code={employee.code} />
    ),
  },
  {
    title: "Joining or leaving",
    cell: ({ kind }) => checklistKindLabels[kind],
  },
  { title: "Date", cell: ({ date }) => formatDate(date) },
  { title: "Tasks done", from: "medium", cell: ({ progress }) => progress },
  { title: "Status", cell: ({ status }) => <StatusBadge status={status} /> },
]

const shownStatuses: Status[] = [
  "notStarted",
  "todo",
  "overdue",
  "done",
  "cancelled",
]

const isIn = (chosen: string[], value: string) =>
  chosen.length === 0 || chosen.includes(value)

/** HR's view of everyone who joins or leaves. */
export function ChecklistsPage() {
  const { data, error, refetch } = useQuery(checklistsQuery)
  const [kinds, setKinds] = useState<string[]>([])
  const [chosen, setChosen] = useState<string[]>([])
  const reset = () => {
    setKinds([])
    setChosen([])
  }
  const rows = data ? rowsOf(data) : []
  const shown = rows.filter(
    ({ kind, status }) => isIn(kinds, kind) && isIn(chosen, status)
  )

  return (
    <>
      <PageHeader
        page="Checklists"
        about={
          !error && (
            <ListCount
              count={data && shown.length}
              one="checklist"
              many="checklists"
            />
          )
        }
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
      ) : (
        <>
          {/* Each count ignores its own filter, so it shows what it would add. */}
          <div className="flex flex-wrap items-center gap-2">
            <FacetedFilter
              title="Joining or leaving"
              options={checklistKinds.map((kind) => ({
                value: kind,
                label: checklistKindLabels[kind],
                count: rows.filter(
                  (row) => row.kind === kind && isIn(chosen, row.status)
                ).length,
              }))}
              selected={kinds}
              onChange={setKinds}
            />
            <FacetedFilter
              title="Status"
              options={shownStatuses.map((status) => ({
                value: status,
                label: statuses[status].label,
                badgeClassName: badgeTones[statuses[status].tone],
                count: rows.filter(
                  (row) => row.status === status && isIn(kinds, row.kind)
                ).length,
              }))}
              selected={chosen}
              onChange={setChosen}
            />
            {kinds.length + chosen.length > 0 && (
              <Button variant="ghost" onClick={reset}>
                Reset
                <XIcon />
              </Button>
            )}
          </div>
          <DataTable
            label="Checklists"
            columns={columns}
            rows={data && shown}
            keyOf={({ to }) => to}
            linkTo={({ to }) => to}
            card={({ employee, kind, date, status, to, progress }) => (
              <PersonItem
                name={employee.fullName}
                code={employee.code}
                to={to}
                description={
                  <>
                    {checklistKindLabels[kind]}, {formatDate(date)}
                    {progress && (
                      <>
                        <br />
                        {progress} tasks done
                      </>
                    )}
                  </>
                }
                badge={<StatusBadge status={status} />}
              />
            )}
            empty={
              rows.length === 0
                ? {
                    title: "No checklists yet",
                    help: "Start one when someone joins or leaves.",
                    action: (
                      <Link
                        to="/checklists/new"
                        className={cn(
                          buttonVariants({ variant: "outline", size: "sm" })
                        )}
                      >
                        Start checklist
                      </Link>
                    ),
                  }
                : {
                    title: "Nothing matches",
                    action: <ResetFilters onReset={reset} />,
                  }
            }
          />
        </>
      )}
    </>
  )
}
