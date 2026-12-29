import { PlusIcon } from "lucide-react"
import { Link } from "react-router"

import { ListCount } from "@/components/list-count"
import { LoadProblem } from "@/components/load-problem"
import { PageHeader } from "@/components/page-header"
import { RowList } from "@/components/row-list"
import { PersonItem } from "@/components/person-item"
import { TaskBoard } from "@/components/task-board"
import { TaskFilterBar, tasksInView, TaskTable } from "@/components/task-list"
import { TaskCalendar } from "@/components/task-calendar"
import {
  ChooseViewOnPhone,
  ExportTasks,
  TaskViews,
  type TaskView,
} from "@/components/task-views"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { useOlder } from "@/hooks/use-older"
import { useFilters } from "@/hooks/use-filters"
import { useTasksPlace } from "@/hooks/use-tasks-place"
import { teamTasksQuery } from "@/lib/task-api"
import { looksBack, showsFinished, taskRules } from "@/lib/task-filters"
import { isOverdue } from "@/lib/task-words"
import { cn } from "@/lib/utils"
import { isClosed } from "../../shared/tasks"
import { officeToday } from "../../shared/today"

/** What the people who report to someone have to do. */
export function TeamTasksPage() {
  const { filters, change } = useFilters(taskRules)
  const { data, error, refetch, older } = useOlder(
    teamTasksQuery,
    looksBack(filters),
    ({ hasOlder }) => hasOlder
  )
  const { newTask, pathOf } = useTasksPlace()
  const linkTo = ({ id }: { id: string }) => pathOf(id)
  const today = officeToday()

  if (error) {
    return (
      <>
        <PageHeader page="Team tasks" />
        <LoadProblem error={error} retry={refetch} />
      </>
    )
  }

  const team = data?.people ?? []
  const everything = data?.tasks ?? []
  // Someone who left can still have tasks, which need someone else now.
  const gone = everything.flatMap(({ assignee }) =>
    assignee && !team.some(({ code }) => code === assignee.code)
      ? [assignee]
      : []
  )
  const people = [
    ...team,
    ...new Map(gone.map((person) => [person.code, person])).values(),
  ]
  const open = everything.filter(({ status }) => !isClosed(status))
  const overdue = open.filter((task) => isOverdue(task, today))
  const isFor = (code: string) => (task: (typeof open)[number]) =>
    task.assignee?.code === code
  const tasksIn = (view: TaskView) => tasksInView(everything, filters, view)
  const free = team.filter(({ code }) => !open.some(isFor(code)))

  return (
    <>
      <PageHeader
        page="Team tasks"
        about={
          <ListCount
            count={data && open.length}
            one="open task"
            many="open tasks"
            note={overdue.length > 0 ? `${overdue.length} overdue` : undefined}
          />
        }
        actions={
          <>
            <ChooseViewOnPhone />
            <ExportTasks tasksIn={tasksIn} />
          </>
        }
        mainOnPhone="plus"
        main={
          <Link to={newTask()} className={cn(buttonVariants())}>
            <PlusIcon />
            New task
          </Link>
        }
      />
      <TaskViews
        bar={(view, choice) => (
          <TaskFilterBar
            tasks={everything}
            filters={filters}
            onChange={change}
            view={view}
            views={choice}
            people={people}
          />
        )}
      >
        {(view) => {
          const shown = data && tasksIn(view)
          if (view === "board") {
            return <TaskBoard tasks={shown} other="doer" linkTo={linkTo} />
          }
          return view === "calendar" ? (
            <TaskCalendar tasks={shown} other="doer" linkTo={linkTo} />
          ) : (
            <TaskTable
              label="Team tasks"
              tasks={shown}
              other="doer"
              linkTo={linkTo}
              empty={{
                title: "Nobody in your team has a task",
                help: "Private tasks of your team don't appear here.",
              }}
              older={showsFinished(filters) ? older : undefined}
              isFiltered={everything.length > 0}
              onReset={change}
            />
          )
        }}
      </TaskViews>
      {free.length > 0 && (
        <Card role="group" aria-label="Without an open task">
          <CardHeader className="border-b">
            <CardTitle>Without an open task</CardTitle>
          </CardHeader>
          <CardContent>
            <RowList className="md:grid @2xl:grid-cols-2 @4xl:grid-cols-3">
              {free.map(({ code, fullName }) => (
                <PersonItem
                  key={code}
                  name={fullName}
                  code={code}
                  to={newTask(code)}
                  description="Give a task"
                />
              ))}
            </RowList>
          </CardContent>
        </Card>
      )}
    </>
  )
}
