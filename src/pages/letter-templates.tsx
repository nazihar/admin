import { useQuery } from "@tanstack/react-query"
import { PlusIcon } from "lucide-react"
import { Link } from "react-router"

import { DataTable, type Column } from "@/components/data-table"
import { ListCount } from "@/components/list-count"
import { LoadProblem } from "@/components/load-problem"
import { RowCard } from "@/components/row-card"
import { SettingsHeader } from "@/components/settings-header"
import { StatusBadge } from "@/components/status-badge"
import { buttonVariants } from "@/components/ui/button"
import { letterTemplatesQuery } from "@/lib/api"
import { cn } from "@/lib/utils"
import type { LetterTemplate } from "../../shared/letters"

const columns: Column<LetterTemplate>[] = [
  { title: "Template", isLink: true, cell: ({ name }) => name },
  {
    title: "Status",
    cell: ({ active }) => <StatusBadge status={active ? "on" : "off"} />,
  },
]

export function LetterTemplatesPage() {
  const { data: templates, error, refetch } = useQuery(letterTemplatesQuery)

  return (
    <div className="flex flex-col gap-4">
      <SettingsHeader
        page="Letters"
        about={
          !error && (
            <ListCount
              count={templates?.length}
              one="template"
              many="templates"
            />
          )
        }
        actions={
          !error && (
            <Link to="/settings/letters/new" className={cn(buttonVariants())}>
              <PlusIcon />
              New template
            </Link>
          )
        }
      />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : (
        <DataTable
          label="Templates"
          columns={columns}
          rows={templates}
          keyOf={({ id }) => id}
          linkTo={({ id }) => `/settings/letters/${id}`}
          card={({ id, name, active }) => (
            <RowCard
              to={`/settings/letters/${id}`}
              title={name}
              badge={<StatusBadge status={active ? "on" : "off"} />}
            />
          )}
          empty={{
            title: "No templates yet",
            action: (
              <Link
                to="/settings/letters/new"
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" })
                )}
              >
                New template
              </Link>
            ),
          }}
        />
      )}
    </div>
  )
}
