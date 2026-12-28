import { MailIcon, PlusIcon } from "lucide-react"
import { Link, useLocation, useSearchParams } from "react-router"

import { ListCount } from "@/components/list-count"
import { LoadProblem } from "@/components/load-problem"
import { PageHeader } from "@/components/page-header"
import { TaskFilterBar, tasksInView, TaskTable } from "@/components/task-list"
import { TaskBoard } from "@/components/task-board"
import { TaskCalendar } from "@/components/task-calendar"
import { ExportTasks, TaskViews } from "@/components/task-views"
import { buttonVariants } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useOlder } from "@/hooks/use-older"
import { useFilters } from "@/hooks/use-filters"
import { useTasksPlace } from "@/hooks/use-tasks-place"
import { myTasksQuery } from "@/lib/task-api"
import { looksBack, showsFinished, taskRules } from "@/lib/task-filters"
import { cn } from "@/lib/utils"
import { isClosed, type TaskLists } from "../../shared/tasks"

const lists = {
  mine: {
    label: "For me",
    other: "giver",
    title: "Nothing to do",
    help: "Tasks that you add for yourself, and that others give you, appear here.",
  },
  given: {
    label: "Given to others",
    other: "doer",
    title: "Nothing given to others",
    help: "Give someone a task to follow it here until it is done.",
  },
  following: {
    label: "Following",
    other: "doer",
    title: "Nothing to follow",
    help: "Tasks of others that you follow, or that someone named you in, appear here.",
  },
} as const satisfies Record<keyof TaskLists, object>

const names = Object.keys(lists) as (keyof TaskLists)[]

/** What someone has to do, and what they wait for from others. */
export function MyTasksPage() {
  const [address, setAddress] = useSearchParams()
  const list = names.find((name) => name === address.get("list")) ?? "mine"
  const { filters: kept, change } = useFilters(taskRules)
  // In the first tab every task is for the same person.
  const hasPeople = list !== "mine"
  const filters = hasPeople ? kept : { ...kept, people: [] }
  const { data, error, refetch, older } = useOlder(
    myTasksQuery,
    looksBack(filters),
    ({ hasOlder }) => hasOlder
  )
  // The open tab and view stay the same behind a task and after it.
  const { newTask, pathOf } = useTasksPlace()
  const { search } = useLocation()
  const tasks = data?.[list] ?? []
  const people = new Map(
    tasks.flatMap(({ assignee }) =>
      assignee ? [[assignee.code, assignee]] : []
    )
  )
  const linkTo = ({ id }: { id: string }) => pathOf(id)
  const openCount = (name: keyof TaskLists) =>
    data?.[name].filter(({ status }) => !isClosed(status)).length

  return (
    <>
      <PageHeader
        page="My tasks"
        about={
          <ListCount
            count={openCount("mine")}
            one="open task for you"
            many="open tasks for you"
          />
        }
        actions={
          <>
            <ExportTasks
              tasksIn={(view) => tasksInView(tasks, filters, view)}
            />
            <Link
              to={`/tasks/emails${search}`}
              className={cn(buttonVariants({ variant: "outline" }))}
            >
              <MailIcon />
              Emails
            </Link>
            <Link to={newTask()} className={cn(buttonVariants())}>
              <PlusIcon />
              New task
            </Link>
          </>
        }
      />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : (
        <Tabs
          value={list}
          onValueChange={(name: string) => {
            const changed = new URLSearchParams(address)
            if (name === "mine") changed.delete("list")
            else changed.set("list", name)
            setAddress(changed, { replace: true })
          }}
          className="gap-4"
        >
          <TabsList>
            {names.map((name) => (
              <TabsTrigger key={name} value={name}>
                {lists[name].label}
                {!!openCount(name) && (
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {openCount(name)}
                  </span>
                )}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value={list} className="flex flex-col gap-4">
            <TaskViews
              bar={(view, choice) => (
                <TaskFilterBar
                  tasks={tasks}
                  filters={filters}
                  onChange={change}
                  view={view}
                  views={choice}
                  people={hasPeople ? [...people.values()] : undefined}
                />
              )}
            >
              {(view) => {
                const found = data && tasksInView(tasks, filters, view)
                if (view === "board") {
                  return (
                    <TaskBoard
                      tasks={found}
                      other={lists[list].other}
                      linkTo={linkTo}
                    />
                  )
                }
                return view === "calendar" ? (
                  <TaskCalendar
                    tasks={found}
                    other={lists[list].other}
                    linkTo={linkTo}
                  />
                ) : (
                  <TaskTable
                    label={lists[list].label}
                    tasks={found}
                    other={lists[list].other}
                    linkTo={linkTo}
                    empty={{
                      title: lists[list].title,
                      help: lists[list].help,
                      action: list !== "following" && (
                        <Link
                          to={newTask()}
                          className={cn(
                            buttonVariants({
                              variant: "outline",
                              size: "sm",
                            })
                          )}
                        >
                          New task
                        </Link>
                      ),
                    }}
                    older={showsFinished(filters) ? older : undefined}
                    isFiltered={tasks.length > 0}
                    onReset={change}
                  />
                )
              }}
            </TaskViews>
          </TabsContent>
        </Tabs>
      )}
    </>
  )
}
