import type { ReactNode } from "react"
import { Link } from "react-router"

import { StatusBadge } from "@/components/status-badge"
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemFooter,
  ItemTitle,
} from "@/components/ui/item"
import { requestStatus } from "@/lib/status"
import type { RequestSummary } from "../../shared/requests"

/** A row of a table of requests, on a phone. */
export function RequestRowCard({
  request,
  to,
  title,
  description,
  before,
  actions,
}: {
  request: RequestSummary
  to: string
  title: ReactNode
  description: string
  before?: ReactNode
  /** Buttons, if anything can be done. */
  actions?: ReactNode
}) {
  return (
    <Item
      variant="outline"
      size="sm"
      role="listitem"
      className="relative has-[a:hover]:bg-muted"
    >
      {before}
      <ItemContent className="min-w-0">
        <ItemTitle>
          {/* The link is stretched over the whole card. */}
          <Link
            to={to}
            className="outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring"
          >
            {title}
          </Link>
        </ItemTitle>
        <ItemDescription className="line-clamp-none">
          {description}
        </ItemDescription>
      </ItemContent>
      <ItemFooter className="flex-wrap">
        <StatusBadge status={requestStatus(request)} />
        {actions && (
          <div className="relative z-10 ml-auto flex gap-2">{actions}</div>
        )}
      </ItemFooter>
    </Item>
  )
}
