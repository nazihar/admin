import { useQuery } from "@tanstack/react-query"
import { PlusIcon } from "lucide-react"
import { Link } from "react-router"

import { DataTable, type Column } from "@/components/data-table"
import { ListCount } from "@/components/list-count"
import { LoadProblem } from "@/components/load-problem"
import { PageHeader } from "@/components/page-header"
import { RowCard } from "@/components/row-card"
import { buttonVariants } from "@/components/ui/button"
import { formatCount } from "@/lib/format"
import { templatesQuery } from "@/lib/template-api"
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

const pathOf = ({ id }: TemplateSummary) => `/projects/templates/${id}`

/** Work that comes back, ready to start as a project. */
export function TemplatesPage() {
  const { data, error, refetch } = useQuery(templatesQuery)
  const templates = data?.all

  return (
    <>
      <PageHeader
        parents={[{ to: "/projects", label: "Projects" }]}
        page="Templates"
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
          data?.canAdd && (
            <Link to="/projects/templates/new" className={buttonVariants()}>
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
            action: data?.canAdd && (
              <Link
                to="/projects/templates/new"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                New template
              </Link>
            ),
          }}
        />
      )}
    </>
  )
}
