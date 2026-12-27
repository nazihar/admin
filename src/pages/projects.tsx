import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { PlusIcon, SearchIcon, XIcon } from "lucide-react"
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
import { Button, buttonVariants } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import { formatDate } from "@/lib/format"
import { projectsQuery } from "@/lib/project-api"
import { badgeTones, statuses } from "@/lib/status"
import { mainDayOf } from "@/lib/template-words"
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

/** Those that someone works on, and those that everyone can read. */
export function ProjectsPage() {
  const { data, error, refetch } = useQuery(projectsQuery)
  const [search, setSearch] = useState("")
  const [chosen, setChosen] = useState<string[]>(["active"])
  const words = search.trim().toLowerCase().split(/\s+/)
  const found = (data ?? []).filter(({ name, owner }) =>
    words.every((word) =>
      `${name} ${owner.fullName}`.toLowerCase().includes(word)
    )
  )
  const shown = found
    .filter((one) => chosen.length === 0 || chosen.includes(statusOf(one)))
    // Their own come first.
    .toSorted((one, other) => Number(other.isMember) - Number(one.isMember))
  const newProject = (
    <Link
      to="/projects/new"
      className={buttonVariants({ variant: "outline", size: "sm" })}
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
          <Link to="/projects/new" className={buttonVariants()}>
            <PlusIcon />
            New project
          </Link>
        }
      />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <InputGroup className="basis-full sm:max-w-xs sm:basis-auto">
              <InputGroupAddon>
                <SearchIcon />
              </InputGroupAddon>
              <InputGroupInput
                type="search"
                aria-label="Search projects"
                placeholder="Project or owner"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </InputGroup>
            <FacetedFilter
              title="Status"
              options={(["active", "closed"] as const).map((status) => ({
                value: status,
                label: statuses[status].label,
                badgeClassName: badgeTones[statuses[status].tone],
                count: found.filter((one) => statusOf(one) === status).length,
              }))}
              selected={chosen}
              onChange={setChosen}
            />
            {chosen.length > 0 && (
              <Button variant="ghost" onClick={() => setChosen([])}>
                Reset
                <XIcon />
              </Button>
            )}
          </div>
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
                    action: (
                      <ResetFilters
                        onReset={() => {
                          setSearch("")
                          setChosen([])
                        }}
                      />
                    ),
                  }
            }
          />
        </>
      )}
    </>
  )
}
