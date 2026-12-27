import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { PlusIcon } from "lucide-react"
import { Link } from "react-router"

import { FacetedFilter } from "@/components/faceted-filter"
import { ListCount } from "@/components/list-count"
import { LoadProblem } from "@/components/load-problem"
import { PageHeader } from "@/components/page-header"
import { PersonItem } from "@/components/person-item"
import { openTasks, TaskFilterBar, TaskTable } from "@/components/task-list"
import { TaskCalendar } from "@/components/task-calendar"
import { TaskViews } from "@/components/task-views"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { useTasksPlace } from "@/hooks/use-tasks-place"
import { teamTasksQuery } from "@/lib/task-api"
import { findTasks, isOverdue } from "@/lib/task-words"
import { isClosed } from "../../shared/tasks"
import { officeToday } from "../../shared/today"

/** What the people who report to someone have to do. */
export function TeamTasksPage() {
  const { data, error, refetch } = useQuery(teamTasksQuery)
  const [filters, setFilters] = useState(openTasks)
  const [chosen, setChosen] = useState<string[]>([])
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
  const found = findTasks(everything, filters, today)
  const shown = found.filter(
    ({ assignee }) =>
      assignee && (chosen.length === 0 || chosen.includes(assignee.code))
  )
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
          <Link to={newTask()} className={buttonVariants()}>
            <PlusIcon />
            New task
          </Link>
        }
      />
      <TaskViews
        choices={["list", "calendar"]}
        tasksIn={() => shown}
        bar={() => (
          <TaskFilterBar
            tasks={everything}
            filters={filters}
            onChange={setFilters}
          >
            <FacetedFilter
              title="Person"
              options={people.map(({ code, fullName }) => ({
                value: code,
                label: fullName,
                count: found.filter(isFor(code)).length,
              }))}
              selected={chosen}
              onChange={setChosen}
            />
          </TaskFilterBar>
        )}
      >
        {(view) =>
          view === "calendar" ? (
            <TaskCalendar tasks={data && shown} other="doer" linkTo={linkTo} />
          ) : (
            <TaskTable
              label="Team tasks"
              tasks={data && shown}
              other="doer"
              linkTo={linkTo}
              empty={{
                title: "Nobody in your team has a task",
                help: "Private tasks of your team don't appear here.",
              }}
              isFiltered={everything.length > 0}
              onReset={(all) => {
                setFilters(all)
                setChosen([])
              }}
            />
          )
        }
      </TaskViews>
      {free.length > 0 && (
        <Card role="group" aria-label="Without an open task">
          <CardHeader className="border-b">
            <CardTitle>Without an open task</CardTitle>
          </CardHeader>
          <CardContent
            role="list"
            className="grid gap-2 @2xl:grid-cols-2 @4xl:grid-cols-3"
          >
            {free.map(({ code, fullName }) => (
              <PersonItem
                key={code}
                name={fullName}
                code={code}
                to={newTask(code)}
                description="Give a task"
              />
            ))}
          </CardContent>
        </Card>
      )}
    </>
  )
}
