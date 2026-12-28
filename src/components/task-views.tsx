import type { ReactNode } from "react"
import { CalendarDaysIcon, Columns3Icon, ListIcon } from "lucide-react"
import { useSearchParams } from "react-router"

import { ExportButton } from "@/components/export-button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { download, makeExcel } from "@/lib/excel"
import { taskSheet } from "@/lib/task-file"
import { sortTasks } from "@/lib/task-words"
import type { TaskSummary } from "../../shared/tasks"
import { officeToday } from "../../shared/today"

const views = {
  list: { label: "List", icon: ListIcon },
  board: { label: "Board", icon: Columns3Icon },
  calendar: { label: "Calendar", icon: CalendarDaysIcon },
}
export type TaskView = keyof typeof views
const choices = Object.keys(views) as TaskView[]

/** The first one opens at the start. */
const viewIn = (address: URLSearchParams) =>
  choices.find((one) => one === address.get("view")) ?? choices[0]

/** Saves what the open view shows now. It stands in the page's header. */
export function ExportTasks({
  tasksIn,
}: {
  tasksIn: (view: TaskView) => TaskSummary[]
}) {
  const [address] = useSearchParams()
  const tasks = tasksIn(viewIn(address))

  return (
    <ExportButton
      disabled={tasks.length === 0}
      save={async () =>
        download(
          await makeExcel([taskSheet(sortTasks(tasks))]),
          `tasks-${officeToday()}.xlsx`
        )
      }
    />
  )
}

/**
 * The same tasks in more than one way. The one that is open is in the address,
 * so it stays behind a task and after it.
 */
export function TaskViews({
  bar,
  children,
}: {
  /** The filters, with the choice of the view in its place. */
  bar: (view: TaskView, choice: ReactNode) => ReactNode
  children: (view: TaskView) => ReactNode
}) {
  const [address, setAddress] = useSearchParams()
  const view = viewIn(address)

  function change(next: TaskView) {
    const changed = new URLSearchParams(address)
    if (next === choices[0]) changed.delete("view")
    else changed.set("view", next)
    setAddress(changed, { replace: true })
  }

  return (
    <Tabs value={view} onValueChange={change} className="gap-4">
      {bar(
        view,
        <TabsList aria-label="View">
          {choices.map((one) => {
            const { label, icon: Icon } = views[one]
            return (
              <TabsTrigger key={one} value={one}>
                <Icon />
                {label}
              </TabsTrigger>
            )
          })}
        </TabsList>
      )}
      <TabsContent value={view} className="flex flex-col gap-4">
        {children(view)}
      </TabsContent>
    </Tabs>
  )
}
