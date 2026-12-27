import type { ReactNode } from "react"
import { CalendarDaysIcon, Columns3Icon, ListIcon } from "lucide-react"
import { useSearchParams } from "react-router"

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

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
  children,
}: {
  /** The first one opens at the start. */
  choices: TaskView[]
  /** The filters, beside the choices. */
  bar: (view: TaskView) => ReactNode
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

  return (
    <Tabs value={view} onValueChange={change} className="gap-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 basis-full md:flex-1 md:basis-0">
          {bar(view)}
        </div>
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
      </div>
      <TabsContent value={view} className="flex flex-col gap-4">
        {children(view)}
      </TabsContent>
    </Tabs>
  )
}
