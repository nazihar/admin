import { Link } from "react-router"

import { PersonAvatar } from "@/components/person"
import { StatusBadge } from "@/components/status-badge"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { formatDay } from "@/lib/format"
import { recordForms } from "@/lib/record-fields"
import type { RequestSummary } from "../../shared/requests"

/** One request in a list. The whole row opens it. */
export function RequestItem({ request }: { request: RequestSummary }) {
  const { employee, section, sentAt, status } = request

  return (
    <div role="listitem">
      <Item
        variant="outline"
        size="sm"
        render={<Link to={`/requests/${request.id}`} />}
      >
        <ItemMedia>
          <PersonAvatar name={employee.fullName} />
        </ItemMedia>
        <ItemContent className="min-w-0">
          <ItemTitle>{employee.fullName}</ItemTitle>
          <ItemDescription>
            {recordForms[section].title}, sent {formatDay(sentAt)}
          </ItemDescription>
        </ItemContent>
        <ItemActions>
          <StatusBadge status={status} />
        </ItemActions>
      </Item>
    </div>
  )
}
