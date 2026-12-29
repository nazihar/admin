import { MegaphoneIcon } from "lucide-react"

import { RowCard } from "@/components/row-card"
import { StatusBadge } from "@/components/status-badge"
import { ItemMedia } from "@/components/ui/item"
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
    <RowCard
      media={
        <ItemMedia variant="icon">
          <MegaphoneIcon />
        </ItemMedia>
      }
      title={notice.title}
      description={formatDay(notice.writtenAt)}
      to={`/notices/${notice.id}`}
      badge={
        (withStatus || notice.isNew) && (
          <StatusBadge status={noticeStatus(notice)} />
        )
      }
    />
  )
}
