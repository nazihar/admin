import { Link } from "react-router"

import { PersonItem } from "@/components/person-item"
import { StatusBadge } from "@/components/status-badge"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/components/ui/item"
import {
  approvalPathOf,
  detailsLineOf,
  ownPathOf,
  titleOf,
} from "@/lib/request-words"
import { requestStatus } from "@/lib/status"
import type { RequestSummary } from "../../shared/requests"

/** Someone else's request. */
export function RequestItem({ request }: { request: RequestSummary }) {
  const { employee } = request

  return (
    <PersonItem
      name={employee.fullName}
      code={employee.code}
      to={approvalPathOf(request)}
      description={
        <>
          {titleOf(request)}
          <br />
          {detailsLineOf(request)}
        </>
      }
      badge={<StatusBadge status={requestStatus(request)} />}
    />
  )
}

/** The signed-in person's own request, so it doesn't say whose it is. */
export function OwnRequestItem({ request }: { request: RequestSummary }) {
  return (
    <div role="listitem">
      <Item
        variant="outline"
        size="sm"
        render={<Link to={ownPathOf(request)} />}
      >
        <ItemContent className="min-w-0">
          <ItemTitle>{titleOf(request)}</ItemTitle>
          <ItemDescription className="line-clamp-none">
            {detailsLineOf(request)}
          </ItemDescription>
        </ItemContent>
        <ItemActions>
          <StatusBadge status={requestStatus(request)} />
        </ItemActions>
      </Item>
    </div>
  )
}
