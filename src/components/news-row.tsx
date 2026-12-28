import {
  BellIcon,
  FolderKanbanIcon,
  type LucideIcon,
  InboxIcon,
  KeyRoundIcon,
  LaptopIcon,
  ListTodoIcon,
  MegaphoneIcon,
  FilePenIcon,
  UserIcon,
} from "lucide-react"
import { Link } from "react-router"

import { PersonAvatar } from "@/components/person"
import { StatusBadge } from "@/components/status-badge"
import { formatAgo } from "@/lib/format"
import type { Status } from "@/lib/status"
import { cn } from "@/lib/utils"
import {
  newsKinds,
  type News,
  type NewsArea,
  type NewsStatus,
} from "../../shared/notifications"

const areaIcons: Record<NewsArea, LucideIcon> = {
  logins: KeyRoundIcon,
  requests: InboxIcon,
  records: UserIcon,
  notices: MegaphoneIcon,
  office: LaptopIcon,
  tasks: ListTodoIcon,
  memos: FilePenIcon,
  system: BellIcon,
}

export const newsStatus = (status: NewsStatus): Status => status

/** Whoever did it, or a sign for what it is about. */
export function NewsPicture({ news }: { news: News }) {
  const Icon =
    news.kind === "project_joined" || news.kind === "project_closed"
      ? FolderKanbanIcon
      : areaIcons[newsKinds[news.kind].area]
  return news.by ? (
    <PersonAvatar name={news.by.name} code={news.by.code} />
  ) : (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted">
      <Icon className="size-4" />
    </span>
  )
}

/** Such as "Babul Example asked for leave". */
export const NewsWords = ({ news: { by, text } }: { news: News }) => (
  <span className="block leading-snug font-normal break-words">
    {by && <span className="font-medium">{by.name} </span>}
    <span className={by ? undefined : "font-medium"}>{text}</span>
  </span>
)

/** A blue dot, or its empty place. */
export const NewDot = ({ isNew }: { isNew: boolean }) => (
  <span
    className={cn("size-2 shrink-0 rounded-full", isNew && "bg-blue-500")}
  >
    {isNew && <span className="sr-only">New</span>}
  </span>
)

/** One piece of news in the tray, and on the page on a phone. */
export function NewsRow({
  news,
  className,
}: {
  news: News
  className?: string
}) {
  return (
    <div role="listitem">
      <Link
        to={news.path}
        className={cn(
          "flex items-start gap-3 rounded-md px-2 py-2.5 text-sm transition-colors outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset",
          className
        )}
      >
        <NewsPicture news={news} />
        <span className="min-w-0 flex-1">
          <NewsWords news={news} />
          {news.detail && (
            <span className="mt-0.5 block break-words text-muted-foreground">
              {news.detail}
            </span>
          )}
          <span className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {news.status && <StatusBadge status={newsStatus(news.status)} />}
            {formatAgo(news.at)}
          </span>
        </span>
        <span className="mt-1.5 flex">
          <NewDot isNew={news.isNew} />
        </span>
      </Link>
    </div>
  )
}
