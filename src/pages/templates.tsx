import { useQuery } from "@tanstack/react-query"
import { PlusIcon } from "lucide-react"
import { Link } from "react-router"

import { DataTable, type Column } from "@/components/data-table"
import { ListCount } from "@/components/list-count"
import { LoadProblem } from "@/components/load-problem"
import { RowCard } from "@/components/row-card"
import { SettingsHeader } from "@/components/settings-header"
import { buttonVariants } from "@/components/ui/button"
import { Refused } from "@/lib/api"
import { formatCount } from "@/lib/format"
import { templatesQuery } from "@/lib/template-api"
import { cn } from "@/lib/utils"
import type { TemplateSummary } from "../../shared/templates"

const columns: Column<TemplateSummary>[] = [
  { title: "Template", isLink: true, cell: ({ name }) => name },
  {
    title: "Description",
    from: "medium",
    isLong: true,
    cell: ({ description }) => description,
  },
  { title: "Tasks", cell: ({ tasks }) => tasks },
]

const pathOf = ({ id }: TemplateSummary) => `/settings/templates/${id}`

/** Work that comes back, ready to start as a project. */
export function TemplatesPage() {
  const { data, refetch, ...query } = useQuery(templatesQuery)
  // Everyone else only starts projects from them.
  const error =
    query.error ??
    (data && !data.canAdd ? new Refused({ error: "not_allowed" }) : null)
  const templates = data?.all

  return (
    <div className="flex flex-col gap-4">
      <SettingsHeader
        page="Project templates"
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
            <Link to="/settings/templates/new" className={cn(buttonVariants())}>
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
          linkTo={pathOf}
          card={(template) => (
            <RowCard
              title={template.name}
              to={pathOf(template)}
              description={
                <>
                  {template.description && (
                    <>
                      {template.description}
                      <br />
                    </>
                  )}
                  {formatCount(template.tasks, "task", "tasks")}
                </>
              }
            />
          )}
          empty={{
            title: "No templates yet",
            help: "A template keeps the tasks of work that comes back, such as a yearly event, so that a project can start with them.",
            action: (
              <Link
                to="/settings/templates/new"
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
