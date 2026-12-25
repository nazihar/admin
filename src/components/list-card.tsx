import { Children, type ReactNode } from "react"

import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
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
  empty: ReactNode
  action?: ReactNode
  /** Shown above the list. */
  before?: ReactNode
  children?: ReactNode
}) {
  return (
    <Card role="group" aria-label={title}>
      <CardHeader className="border-b">
        <CardTitle>{title}</CardTitle>
        {action && <CardAction>{action}</CardAction>}
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {before}
        {Children.count(children) === 0 ? (
          <p className="text-sm text-muted-foreground">{empty}</p>
        ) : (
          <ItemGroup className="gap-2">{children}</ItemGroup>
        )}
      </CardContent>
    </Card>
  )
}
