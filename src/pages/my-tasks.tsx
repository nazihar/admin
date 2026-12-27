import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { MailIcon, PlusIcon } from "lucide-react"
import { Link, useSearchParams } from "react-router"

import { ListCount } from "@/components/list-count"
import { LoadProblem } from "@/components/load-problem"
import { PageHeader } from "@/components/page-header"
import { openTasks, TaskFilterBar, TaskTable } from "@/components/task-list"
import { buttonVariants } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { myTasksQuery } from "@/lib/task-api"
import { findTasks, inGroups, taskGroup } from "@/lib/task-words"
import { isClosed, type TaskLists } from "../../shared/tasks"
import { officeToday } from "../../shared/today"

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
  const { data, error, refetch } = useQuery(myTasksQuery)
  const [filters, setFilters] = useState(openTasks)
  const today = officeToday()
  // The open tab stays the same behind a task and after it.
  const search = list === "mine" ? "" : `?list=${list}`
  const tasks = data?.[list] ?? []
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
            <Link
              to={`/tasks/emails${search}`}
              className={buttonVariants({ variant: "outline" })}
            >
              <MailIcon />
              Emails
            </Link>
            <Link to={`/tasks/new${search}`} className={buttonVariants()}>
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
          onValueChange={(name: string) =>
            setAddress(name === "mine" ? {} : { list: name }, { replace: true })
          }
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
            <TaskFilterBar
              tasks={tasks}
              filters={filters}
              onChange={setFilters}
            />
            <TaskTable
              label={lists[list].label}
              tasks={data && inGroups(findTasks(tasks, filters), today)}
              other={lists[list].other}
              linkTo={({ id }) => `/tasks/${id}${search}`}
              groupOf={(task) => taskGroup(task, today)}
              empty={{
                title: lists[list].title,
                help: lists[list].help,
                action: list !== "following" && (
                  <Link
                    to={`/tasks/new${search}`}
                    className={buttonVariants({
                      variant: "outline",
                      size: "sm",
                    })}
                  >
                    New task
                  </Link>
                ),
              }}
              isFiltered={tasks.length > 0}
              onReset={setFilters}
            />
          </TabsContent>
        </Tabs>
      )}
    </>
  )
}
