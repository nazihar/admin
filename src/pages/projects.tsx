import { useQuery } from "@tanstack/react-query"
import { PlusIcon } from "lucide-react"
import { Link } from "react-router"

import { DataTable, type Column } from "@/components/data-table"
import { ResetFilters } from "@/components/empty-state"
import { FacetedFilter } from "@/components/faceted-filter"
import { ListCount } from "@/components/list-count"
import { LoadProblem } from "@/components/load-problem"
import { PageHeader } from "@/components/page-header"
import { PersonName } from "@/components/person"
import {
  ProgressWords,
  ProjectProgress,
  ProjectStatusBadges,
} from "@/components/project-parts"
import { RowCard } from "@/components/row-card"
import { TableBar } from "@/components/table-bar"
import { buttonVariants } from "@/components/ui/button"
import { useFilters } from "@/hooks/use-filters"
import { allows, choices, hasWords, text } from "@/lib/address-filters"
import { formatDate } from "@/lib/format"
import { projectsQuery } from "@/lib/project-api"
import { badgeTones, statuses } from "@/lib/status"
import { mainDayOf } from "@/lib/template-words"
import { cn } from "@/lib/utils"
import type { ProjectSummary } from "../../shared/projects"

const columns: Column<ProjectSummary>[] = [
  { title: "Project", isLink: true, cell: ({ name }) => name },
  {
    title: "Owner",
    isShort: true,
    cell: ({ owner }) => <PersonName name={owner.fullName} code={owner.code} />,
  },
  {
    title: "Tasks",
    cell: ({ tasks }) => <ProjectProgress tasks={tasks} />,
  },
  {
    title: "Date",
    from: "medium",
    cell: ({ endsOn }) => (endsOn ? formatDate(endsOn) : "No date"),
  },
  {
    title: "Status",
    cell: (project) => <ProjectStatusBadges project={project} />,
  },
]

const statusOf = ({ closedAt }: ProjectSummary) =>
  closedAt ? "closed" : "active"

const rules = {
  search: text("search"),
  statuses: choices("status", {
    known: ["active", "closed"],
    start: ["active"],
  }),
}

/** Those that someone works on, and those that everyone can read. */
export function ProjectsPage() {
  const { data, error, refetch } = useQuery(projectsQuery)
  const { filters, change, reset, isFiltered } = useFilters(rules)
  const found = (data ?? []).filter(({ name, owner }) =>
    hasWords(filters.search, name, owner.fullName, owner.code)
  )
  const shown = found
    .filter((one) => allows(filters.statuses, statusOf(one)))
    // Their own come first.
    .toSorted((one, other) => Number(other.isMember) - Number(one.isMember))
  const newProject = (
    <Link
      to="/projects/new"
      className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
    >
      New project
    </Link>
  )

  return (
    <>
      <PageHeader
        page="Projects"
        about={
          !error && (
            <ListCount
              count={data && shown.length}
              one="project"
              many="projects"
            />
          )
        }
        actions={
          <Link to="/projects/new" className={cn(buttonVariants())}>
            <PlusIcon />
            New project
          </Link>
        }
      />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : (
        <>
          <TableBar
            search={{
              label: "Search projects",
              placeholder: "Project or owner",
              value: filters.search,
              onChange: (search) => change({ search }),
            }}
            isFiltered={isFiltered}
            onReset={reset}
          >
            <FacetedFilter
              title="Status"
              options={(["active", "closed"] as const).map((status) => ({
                value: status,
                label: statuses[status].label,
                badgeClassName: badgeTones[statuses[status].tone],
                count: found.filter((one) => statusOf(one) === status).length,
              }))}
              selected={filters.statuses}
              onChange={(statuses) => change({ statuses })}
            />
          </TableBar>
          <DataTable
            label="Projects"
            columns={columns}
            rows={data && shown}
            keyOf={({ id }) => id}
            linkTo={({ id }) => `/projects/${id}`}
            card={(project) => (
              <RowCard
                title={project.name}
                to={`/projects/${project.id}`}
                description={
                  <>
                    {project.owner.fullName}
                    {project.endsOn &&
                      `, ${mainDayOf(project.kind)} ${formatDate(project.endsOn)}`}
                    <br />
                    <ProgressWords tasks={project.tasks} />
                  </>
                }
                badge={<ProjectStatusBadges project={project} />}
              />
            )}
            empty={
              data?.length === 0
                ? {
                    title: "No projects yet",
                    help: "A project keeps the tasks of a larger piece of work together, for the people who work on it.",
                    action: newProject,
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
