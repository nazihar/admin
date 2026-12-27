import { useState, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import {
  ArchiveIcon,
  CalendarIcon,
  PencilIcon,
  PlusIcon,
  RotateCcwIcon,
} from "lucide-react"
import { Link, useParams } from "react-router"

import { AskDialog } from "@/components/ask-dialog"
import type { Column } from "@/components/data-table"
import { FacetedFilter } from "@/components/faceted-filter"
import { LinkedText } from "@/components/linked-text"
import { LoadProblem } from "@/components/load-problem"
import { PageHeader } from "@/components/page-header"
import { PersonName } from "@/components/person"
import {
  ProjectProgress,
  ProjectStatusBadges,
} from "@/components/project-parts"
import { RowCard } from "@/components/row-card"
import { DetailsSkeleton, Loading } from "@/components/skeletons"
import { TableSection } from "@/components/table-section"
import { TaskBoard } from "@/components/task-board"
import { TaskCalendar } from "@/components/task-calendar"
import { openTasks, TaskFilterBar, TaskTable } from "@/components/task-list"
import { TaskViews, type TaskView } from "@/components/task-views"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useTasksPlace } from "@/hooks/use-tasks-place"
import { Refused } from "@/lib/api"
import { formatDate } from "@/lib/format"
import { projectQuery, useChangeProject } from "@/lib/project-api"
import { statuses } from "@/lib/status"
import { findTasks, isOverdue } from "@/lib/task-words"
import { mainDayLabel } from "@/lib/template-words"
import type { HeldEquipment } from "../../shared/equipment"
import type { ProjectDetails } from "../../shared/projects"
import { officeToday } from "../../shared/today"

/** What a project is for, and its tasks as a list, board or calendar. */
export function ProjectPage() {
  const { projectId = "" } = useParams()
  const { newTask } = useTasksPlace()
  const { data: project, error, refetch } = useQuery(projectQuery(projectId))

  return (
    <>
      <PageHeader
        parents={[{ to: "/projects", label: "Projects" }]}
        page={project?.name ?? "Project"}
        badge={project && <ProjectStatusBadges project={project} />}
        actions={
          project && (
            <>
              {project.isOwner && <OwnerButtons project={project} />}
              {project.canAddTasks && (
                <Link to={newTask()} className={buttonVariants()}>
                  <PlusIcon />
                  New task
                </Link>
              )}
            </>
          )
        }
        isLoading={!project && !error}
      />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : (
        <>
          {project ? (
            <About project={project} />
          ) : (
            <Loading>
              <DetailsSkeleton />
            </Loading>
          )}
          {project?.about && project.about.equipment.length > 0 && (
            <EquipmentToReturn equipment={project.about.equipment} />
          )}
          <Tasks project={project} />
        </>
      )}
    </>
  )
}

const equipmentColumns: Column<HeldEquipment>[] = [
  { title: "Name", isLink: true, cell: ({ name }) => name },
  { title: "Type", from: "medium", cell: ({ type }) => type },
  { title: "Sticker number", cell: ({ tag }) => tag },
  { title: "Has it since", cell: ({ givenOn }) => formatDate(givenOn) },
]

function EquipmentToReturn({ equipment }: { equipment: HeldEquipment[] }) {
  return (
    <TableSection
      title="Equipment to give back"
      empty=""
      columns={equipmentColumns}
      rows={equipment}
      keyOf={({ id }) => id}
      linkTo={({ id }) => `/equipment/${id}`}
      card={({ id, name, type, tag, givenOn }) => (
        <RowCard
          to={`/equipment/${id}`}
          title={name}
          description={
            <>
              {[type, tag].filter(Boolean).join(", ")}
              <br />
              Since {formatDate(givenOn)}
            </>
          }
        />
      )}
    />
  )
}

function OwnerButtons({ project }: { project: ProjectDetails }) {
  const { id, closedAt, kind } = project
  const { mutate, error, isPending, reset } = useChangeProject(id)
  const [isOpen, setIsOpen] = useState(false)
  const close = () => {
    setIsOpen(false)
    reset()
  }
  const problem =
    error &&
    (error instanceof Refused && error.code === "already_pending"
      ? "Not opened. There is another open project for this person."
      : "Not saved. Look at the project again, then try once more.")

  return (
    <>
      <Button variant="outline" onClick={() => setIsOpen(true)}>
        {closedAt ? <RotateCcwIcon /> : <ArchiveIcon />}
        {closedAt ? "Open again" : "Close project"}
      </Button>
      {kind ? (
        !closedAt && (
          <Link
            to={`/projects/${id}/date`}
            className={buttonVariants({ variant: "outline" })}
          >
            <CalendarIcon />
            Change date
          </Link>
        )
      ) : (
        <Link
          to={`/projects/${id}/edit`}
          className={buttonVariants({ variant: "outline" })}
        >
          <PencilIcon />
          Edit
        </Link>
      )}
      {closedAt ? (
        <AskDialog
          isOpen={isOpen}
          close={close}
          title="Open this project again?"
          yes="Open again"
          tone={statuses.active.tone}
          problem={problem}
          isPending={isPending}
          onYes={() => mutate({ type: "reopen" }, { onSuccess: close })}
        >
          {kind
            ? "Everyone in HR can add tasks again. Tasks that were cancelled stay cancelled."
            : "Its members can add tasks again."}
        </AskDialog>
      ) : (
        <AskDialog
          isOpen={isOpen}
          close={close}
          title="Close this project?"
          yes="Close project"
          problem={problem}
          isPending={isPending}
          onYes={() => mutate({ type: "close" }, { onSuccess: close })}
        >
          {kind
            ? "Tasks that are still open are cancelled, so nobody has to do them anymore. Nothing is deleted."
            : "Nobody can add tasks to it anymore. Tasks that are still open stay with whoever does them, and nothing is deleted. You can open it again later."}
        </AskDialog>
      )}
    </>
  )
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 break-words">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

function About({ project }: { project: ProjectDetails }) {
  const { description, owner, members, endsOn, isOpen, kind, about } = project
  const today = officeToday()
  const wanted = project.tasks.filter(({ status }) => status !== "cancelled")
  const tasks = {
    total: wanted.length,
    done: wanted.filter(({ status }) => status === "done").length,
    overdue: wanted.filter((task) => isOverdue(task, today)).length,
  }

  return (
    <Card role="group" aria-label="About this project">
      <CardContent className="flex flex-col gap-4 text-sm">
        {description && <LinkedText text={description} />}
        <dl className="grid grid-cols-2 gap-4 @2xl:grid-cols-4">
          <Detail label="Progress">
            <ProjectProgress tasks={tasks} />
          </Detail>
          {about ? (
            <>
              <Detail label="Employee">
                <Link
                  to={`/employees/${about.employee.code}`}
                  className="underline"
                >
                  <PersonName
                    name={about.employee.fullName}
                    code={about.employee.code}
                  />
                </Link>
              </Detail>
              <Detail label={mainDayLabel(kind)}>
                {formatDate(about.date)}
              </Detail>
              <Detail label="Who can see it">
                Only HR. Others see just their own tasks.
              </Detail>
            </>
          ) : (
            <>
              <Detail label="Owner">
                <PersonName name={owner.fullName} code={owner.code} />
              </Detail>
              <Detail label="Ends">
                {endsOn ? formatDate(endsOn) : "No date"}
              </Detail>
              <Detail label="Who can see it">
                {isOpen ? "Everyone in the company" : "Only its members"}
              </Detail>
            </>
          )}
          {members.length > 0 && (
            <div className="col-span-full">
              <Detail label="Members">
                <span className="flex flex-wrap gap-x-4 gap-y-2">
                  {members.map(({ code, fullName }) => (
                    <PersonName key={code} name={fullName} code={code} />
                  ))}
                </span>
              </Detail>
            </div>
          )}
        </dl>
      </CardContent>
    </Card>
  )
}

function Tasks({ project }: { project: ProjectDetails | undefined }) {
  const { newTask, pathOf } = useTasksPlace()
  const [filters, setFilters] = useState(openTasks)
  const [chosen, setChosen] = useState<string[]>([])
  const today = officeToday()
  const tasks = project?.tasks ?? []
  const people = new Map(
    tasks.flatMap(({ assignee }) =>
      assignee ? [[assignee.code, assignee]] : []
    )
  )
  const linkTo = ({ id }: { id: string }) => pathOf(id)

  // A board shows every status, whatever the list and calendar leave out.
  const filtersOf = (view: TaskView) =>
    view === "board" ? { ...filters, statuses: [] } : filters

  const tasksIn = (view: TaskView) =>
    findTasks(tasks, filtersOf(view), today).filter(
      ({ assignee, status }) =>
        (chosen.length === 0 || (assignee && chosen.includes(assignee.code))) &&
        // A board has no column for them.
        !(view === "board" && status === "cancelled")
    )

  return (
    <TaskViews
      choices={["list", "board", "calendar"]}
      tasksIn={tasksIn}
      bar={(view) => (
        <TaskFilterBar
          tasks={tasks}
          filters={filtersOf(view)}
          onChange={(next) =>
            setFilters(
              view === "board" ? { ...next, statuses: filters.statuses } : next
            )
          }
          hasStatus={view !== "board"}
        >
          <FacetedFilter
            title="Person"
            options={[...people.values()].map(({ code, fullName }) => ({
              value: code,
              label: fullName,
              count: findTasks(tasks, filtersOf(view), today).filter(
                ({ assignee }) => assignee?.code === code
              ).length,
            }))}
            selected={chosen}
            onChange={setChosen}
          />
        </TaskFilterBar>
      )}
    >
      {(view) => {
        const shown = project && tasksIn(view)
        if (view === "board") return <TaskBoard tasks={shown} linkTo={linkTo} />
        if (view === "calendar") {
          return <TaskCalendar tasks={shown} other="doer" linkTo={linkTo} />
        }
        return (
          <TaskTable
            label="Tasks"
            tasks={shown}
            other="doer"
            linkTo={linkTo}
            empty={{
              title: "No tasks yet",
              help: project?.canAddTasks
                ? "Add the first one, for yourself or for someone else."
                : undefined,
              action: project?.canAddTasks && (
                <Link
                  to={newTask()}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  New task
                </Link>
              ),
            }}
            isFiltered={tasks.length > 0}
            onReset={(all) => {
              setFilters(all)
              setChosen([])
            }}
          />
        )
      }}
    </TaskViews>
  )
}
