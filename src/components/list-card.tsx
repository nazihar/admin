import { Children, type ReactNode } from "react"

import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { EmptyState } from "@/components/empty-state"
import { ItemGroup } from "@/components/ui/item"

/** A titled list of items, or a sentence when there are none. */
export function ListCard({
  title,
  empty,
  action,
  before,
  children,
}: {
  title: string
  /** What to say when there are no items. */
  empty: string
  /** In the header, or in the empty state while there are no items. */
  action?: ReactNode
  /** Shown above the list. */
  before?: ReactNode
  children?: ReactNode
}) {
  const isEmpty = Children.count(children) === 0

  return (
    <Card role="group" aria-label={title}>
      <CardHeader className="border-b">
        <CardTitle>{title}</CardTitle>
        {action && !isEmpty && <CardAction>{action}</CardAction>}
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {before}
        {isEmpty ? (
          <EmptyState title={empty} action={action} />
        ) : (
          <ItemGroup className="gap-2">{children}</ItemGroup>
        )}
      </CardContent>
    </Card>
  )
}
