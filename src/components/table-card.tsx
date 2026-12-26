import type { ComponentProps, ReactNode } from "react"

import { DataTable } from "@/components/data-table"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

/** A table that shares its page with other things, so it has a title. */
export function TableCard<T>({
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
  /** In the header, or in the empty state while there are no rows. */
  action?: ReactNode
  /** What to say when there are no rows. */
  empty: string
  /** For when the button to fill it stands elsewhere on the page. */
  emptyAction?: ReactNode
} & Omit<
  ComponentProps<typeof DataTable<T>>,
  "label" | "empty" | "isWide" | "isInCard"
>) {
  const isEmpty = rows?.length === 0

  return (
    <Card role="group" aria-label={title}>
      <CardHeader className="border-b">
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
        {action && !isEmpty && <CardAction>{action}</CardAction>}
      </CardHeader>
      <CardContent>
        <DataTable
          label={title}
          rows={rows}
          empty={{ title: empty, action: emptyAction }}
          isInCard
          {...table}
        />
      </CardContent>
    </Card>
  )
}
