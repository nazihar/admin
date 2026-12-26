import type { ReactNode } from "react"
import { Link } from "react-router"

import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/components/ui/item"

/** A row of a table, as a card on a phone. The whole card opens it. */
export function RowCard({
  title,
  description,
  to,
  badge,
}: {
  title: ReactNode
  description?: ReactNode
  /** Left out when there is nothing to open. */
  to?: string | null
  /** At the end, such as a status or a button. */
  badge?: ReactNode
}) {
  return (
    <div role="listitem">
      <Item
        variant="outline"
        size="sm"
        render={to ? <Link to={to} /> : undefined}
      >
        <ItemContent className="min-w-0">
          <ItemTitle>{title}</ItemTitle>
          {description && (
            <ItemDescription className="line-clamp-none">
              {description}
            </ItemDescription>
          )}
        </ItemContent>
        {badge && <ItemActions>{badge}</ItemActions>}
      </Item>
    </div>
  )
}
