import { MegaphoneIcon } from "lucide-react"
import { Link } from "react-router"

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
import type { Status } from "@/lib/status"
import type { NoticeSummary } from "../../shared/notices"

export const noticeStatus = ({ isShown, isNew }: NoticeSummary): Status =>
  isNew ? "new" : isShown ? "shown" : "ended"

/** A notice in a list. Without a status, it only says when it is new. */
export function NoticeItem({
  notice,
  withStatus = false,
}: {
  notice: NoticeSummary
  withStatus?: boolean
}) {
  return (
    <div role="listitem">
      <Item
        variant="outline"
        size="sm"
        render={<Link to={`/notices/${notice.id}`} />}
      >
        <ItemMedia variant="icon">
          <MegaphoneIcon />
        </ItemMedia>
        <ItemContent className="min-w-0">
          <ItemTitle className="line-clamp-none break-words">
            {notice.title}
          </ItemTitle>
          <ItemDescription>{formatDay(notice.writtenAt)}</ItemDescription>
        </ItemContent>
        {(withStatus || notice.isNew) && (
          <ItemActions>
            <StatusBadge status={noticeStatus(notice)} />
          </ItemActions>
        )}
      </Item>
    </div>
  )
}
