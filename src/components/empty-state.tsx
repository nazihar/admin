import type { ReactNode } from "react"

import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"

export type EmptyWords = {
  title: string
  help?: string
  /** The way to fill it, or to see more. */
  action?: ReactNode
}

/** Stands in for a list, page or section that has nothing to show. */
export function EmptyState({ title, help, action }: EmptyWords) {
  return (
    // shadcn/ui's border for this is dashed.
    <Empty className="border max-md:flex-none">
      <EmptyHeader>
        <EmptyTitle>{title}</EmptyTitle>
        {help && <EmptyDescription>{help}</EmptyDescription>}
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  )
}

/** For a table that the filters left without rows. */
export function ResetFilters({ onReset }: { onReset: () => void }) {
  return (
    <Button variant="outline" size="sm" onClick={onReset}>
      Reset filters
    </Button>
  )
}
