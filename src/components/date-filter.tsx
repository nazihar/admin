import { use, useId } from "react"

import { DateInput } from "@/components/date-input"
import { InFilterDrawer } from "@/components/faceted-filter"
import { cn } from "@/lib/utils"

/** One end of a range of days, among the filters of a table. */
export function DateFilter({
  title,
  min,
  value,
  onChange,
}: {
  title: string
  min?: string
  value: string
  onChange: (value: string) => void
}) {
  const id = useId()
  const isInDrawer = use(InFilterDrawer)

  return (
    <div
      className={cn(
        "flex gap-2 text-sm",
        isInDrawer ? "flex-col" : "items-center"
      )}
    >
      <label htmlFor={id} className={cn(isInDrawer && "font-medium")}>
        {title}
      </label>
      <DateInput
        id={id}
        min={min}
        className={isInDrawer ? "h-11" : "w-44"}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  )
}
