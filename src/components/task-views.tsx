import type { ReactNode } from "react"
import { useMutation } from "@tanstack/react-query"
import {
  CalendarDaysIcon,
  Columns3Icon,
  DownloadIcon,
  ListIcon,
} from "lucide-react"
import { useSearchParams } from "react-router"

import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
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

/**
 * The same tasks in more than one way. The one that is open is in the address,
 * so it stays behind a task and after it.
 */
export function TaskViews({
  choices,
  bar,
  tasksIn,
  children,
}: {
  /** The first one opens at the start. */
  choices: TaskView[]
  /** The filters, beside the choices. */
  bar: (view: TaskView) => ReactNode
  /** What a view shows now, for the Excel file. */
  tasksIn: (view: TaskView) => TaskSummary[]
  children: (view: TaskView) => ReactNode
}) {
  const [address, setAddress] = useSearchParams()
  const view = choices.find((one) => one === address.get("view")) ?? choices[0]

  function change(next: TaskView) {
    const changed = new URLSearchParams(address)
    if (next === choices[0]) changed.delete("view")
    else changed.set("view", next)
    setAddress(changed, { replace: true })
  }

  const shown = tasksIn(view)
  const file = useMutation({
    mutationFn: async (tasks: TaskSummary[]) =>
      download(
        await makeExcel([taskSheet(sortTasks(tasks))]),
        `tasks-${officeToday()}.xlsx`
      ),
  })

  return (
    <Tabs value={view} onValueChange={change} className="gap-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 basis-full md:flex-1 md:basis-0">
          {bar(view)}
        </div>
        <div className="flex items-center gap-2">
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
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="Export to Excel"
                  disabled={shown.length === 0 || file.isPending}
                  onClick={() => file.mutate(shown)}
                />
              }
            >
              <DownloadIcon />
            </TooltipTrigger>
            <TooltipContent>Export these tasks to Excel</TooltipContent>
          </Tooltip>
        </div>
      </div>
      {file.error && (
        <p role="alert" className="text-sm text-destructive">
          The file wasn&rsquo;t made. Reload the page, then try again.
        </p>
      )}
      <TabsContent value={view} className="flex flex-col gap-4">
        {children(view)}
      </TabsContent>
    </Tabs>
  )
}
