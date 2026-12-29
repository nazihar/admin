import type { ReactNode } from "react"
import { CalendarDaysIcon, Columns3Icon, ListIcon } from "lucide-react"
import { useLocation, useSearchParams } from "react-router"

import { ExportButton } from "@/components/export-button"
import { useLeave } from "@/components/modal"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useIsPhone } from "@/hooks/use-is-phone"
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

function useTaskView() {
  const [address, setAddress] = useSearchParams()
  const view = viewIn(address)

  function addressOf(next: TaskView) {
    const changed = new URLSearchParams(address)
    if (next === choices[0]) changed.delete("view")
    else changed.set("view", next)
    return changed
  }
  const change = (next: TaskView) =>
    setAddress(addressOf(next), { replace: true })

  return { view, change, addressOf }
}

const ViewTabs = ({ className }: { className?: string }) => (
  <TabsList aria-label="View" className={className}>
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
)

/** Among the page's rarer buttons on a phone, instead of above the tasks. */
export function ChooseViewOnPhone() {
  const isPhone = useIsPhone()
  const { view, addressOf } = useTaskView()
  const { pathname } = useLocation()
  const leave = useLeave()

  // It closes the drawer that it is in.
  function change(next: TaskView) {
    const changed = addressOf(next)
    changed.delete("more")
    leave(changed.size > 0 ? `${pathname}?${changed}` : pathname)
  }

  return (
    isPhone && (
      <Tabs value={view} onValueChange={change}>
        <ViewTabs className="h-11! w-full" />
      </Tabs>
    )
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
  const isPhone = useIsPhone()
  const { view, change } = useTaskView()

  return (
    <Tabs value={view} onValueChange={change} className="gap-4">
      {bar(view, !isPhone && <ViewTabs />)}
      <TabsContent value={view} className="flex flex-col gap-4">
        {children(view)}
      </TabsContent>
    </Tabs>
  )
}
