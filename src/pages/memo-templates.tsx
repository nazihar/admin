import { useQuery } from "@tanstack/react-query"
import { PlusIcon } from "lucide-react"
import { Link } from "react-router"

import { DataTable, type Column } from "@/components/data-table"
import { ListCount } from "@/components/list-count"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { RowCard } from "@/components/row-card"
import { SettingsHeader } from "@/components/settings-header"
import { TableBar } from "@/components/table-bar"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { useFilters } from "@/hooks/use-filters"
import { hasWords, text } from "@/lib/address-filters"
import { Refused } from "@/lib/api"
import { formatDay } from "@/lib/format"
import { memoTemplatesQuery } from "@/lib/memo-api"
import { badgeTones } from "@/lib/status"
import { cn } from "@/lib/utils"
import type { MemoTemplateSummary } from "../../shared/memos"

const rules = { search: text("search") }

const pathOf = ({ id }: MemoTemplateSummary) => `/settings/memos/${id}`

const needsOther = (approvers: MemoTemplateSummary["approvers"]) =>
  approvers.some(({ isGone }) => isGone) && (
    <Badge className={badgeTones.amber}>An approver has left</Badge>
  )

const columns: Column<MemoTemplateSummary>[] = [
  { title: "Template", isLink: true, cell: ({ subject }) => subject },
  {
    title: "Approvers",
    cell: ({ approvers }) => (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {approvers.map((one) => (
          <PersonName key={one.code} name={one.fullName} code={one.code} />
        ))}
        {needsOther(approvers)}
      </div>
    ),
  },
  {
    title: "Last change",
    from: "medium",
    cell: ({ changedAt }) => formatDay(changedAt),
  },
]

const newTemplate = (
  <Link to="/settings/memos/new" className={cn(buttonVariants())}>
    <PlusIcon />
    New template
  </Link>
)

/** Memos that come back, ready to start a new one from. */
export function MemoTemplatesPage() {
  const { filters, change } = useFilters(rules)
  const { data, refetch, ...query } = useQuery(memoTemplatesQuery)
  // Everyone else only starts memos from them.
  const error =
    query.error ??
    (data && !data.canChange ? new Refused({ error: "not_allowed" }) : null)
  const templates = data?.all

  return (
    <div className="flex flex-col gap-4">
      <SettingsHeader
        page="Memo templates"
        about={
          !error && (
            <ListCount
              count={templates?.length}
              one="template"
              many="templates"
            />
          )
        }
        actions={!error && newTemplate}
      />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : (
        <>
          {templates?.length !== 0 && (
            <TableBar
              search={{
                label: "Search templates",
                placeholder: "Template or approver",
                value: filters.search,
                onChange: (search) => change({ search }),
              }}
            />
          )}
          <DataTable
            label="Memo templates"
            columns={columns}
            rows={templates?.filter(({ subject, approvers }) =>
              hasWords(
                filters.search,
                subject,
                ...approvers.map((one) => one.fullName)
              )
            )}
            keyOf={({ id }) => id}
            linkTo={pathOf}
            card={(template) => (
              <RowCard
                title={template.subject}
                to={pathOf(template)}
                description={
                  <>
                    {template.approvers
                      .map(({ fullName }) => fullName)
                      .join(", ")}
                    {needsOther(template.approvers) && (
                      <span className="mt-1 block">
                        {needsOther(template.approvers)}
                      </span>
                    )}
                  </>
                }
              />
            )}
            empty={
              templates?.length
                ? { title: "Nothing matches" }
                : {
                    title: "No memo templates yet",
                    help: "A template is a memo that is ready to use again, with its document, approvers and signature places. Everyone can start a new memo from it.",
                    action: (
                      <Link
                        to="/settings/memos/new"
                        className={cn(
                          buttonVariants({ variant: "outline", size: "sm" })
                        )}
                      >
                        New template
                      </Link>
                    ),
                  }
            }
          />
        </>
      )}
    </div>
  )
}
