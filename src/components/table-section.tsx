import type { ComponentProps, ReactNode } from "react"

import { DataTable } from "@/components/data-table"

/** A table that shares its page with other things, so it has a title above it. */
export function TableSection<T>({
  title,
  description,
  action,
  empty,
  emptyAction = action,
  rows,
  ...table
}: {
  title: string
  description?: ReactNode
  /** Beside the title, or in the empty state while there are no rows. */
  action?: ReactNode
  /** What to say when there are no rows. */
  empty: string
  /** For when the button to fill it stands elsewhere on the page. */
  emptyAction?: ReactNode
} & Omit<ComponentProps<typeof DataTable<T>>, "label" | "empty" | "isInCard">) {
  const isEmpty = rows?.length === 0

  return (
    <section role="group" aria-label={title} className="flex flex-col gap-3">
      <div className="flex min-h-7 items-center justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="font-heading text-base leading-snug font-medium">
            {title}
          </h2>
          {description && (
            <p className="text-sm text-muted-foreground">{description}</p>
          )}
        </div>
        {!isEmpty && action}
      </div>
      <DataTable
        label={title}
        rows={rows}
        empty={{ title: empty, action: emptyAction }}
        {...table}
      />
    </section>
  )
}
