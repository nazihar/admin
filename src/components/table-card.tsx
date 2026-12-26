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
  ...table
}: {
  title: string
  description?: ReactNode
  action?: ReactNode
  /** What to say when there are no rows. */
  empty: string
} & Omit<
  ComponentProps<typeof DataTable<T>>,
  "label" | "empty" | "isWide" | "isInCard"
>) {
  return (
    <Card role="group" aria-label={title}>
      <CardHeader className="border-b">
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
        {action && <CardAction>{action}</CardAction>}
      </CardHeader>
      <CardContent>
        <DataTable label={title} empty={{ title: empty }} isInCard {...table} />
      </CardContent>
    </Card>
  )
}
