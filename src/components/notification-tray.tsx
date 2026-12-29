import { useState } from "react"
import { BellIcon, CheckCheckIcon, ListIcon, SettingsIcon } from "lucide-react"
import { Link } from "react-router"

import { EmptyState } from "@/components/empty-state"
import { NewsRow } from "@/components/news-row"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover"
import { usePageDrawer } from "@/hooks/use-page-drawer"
import { formatDay } from "@/lib/format"
import { useNews, useReadNews } from "@/lib/news-api"
import { cn } from "@/lib/utils"

const mostCounted = 99

/** What others did that concerns this person. Open work is on Home. */
export function NotificationTray() {
  const [open, setOpen] = useState(false)
  const list = useNews()
  const { mutate: read } = useReadNews()
  const { path: pathToSettings } = usePageDrawer("notifications")
  const { unread, news } = list ?? { unread: 0, news: [] }

  const today = formatDay(new Date().toISOString())
  const groups = [
    { label: "Today", news: news.filter(({ at }) => formatDay(at) === today) },
    {
      label: "Earlier",
      news: news.filter(({ at }) => formatDay(at) !== today),
    },
  ].filter((group) => group.news.length > 0)
  const link = cn(buttonVariants({ variant: "outline" }))

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            size="icon"
            className="relative max-md:size-10"
            aria-label={
              unread > 0 ? `Notifications, ${unread} new` : "Notifications"
            }
          />
        }
      >
        <BellIcon className="max-md:size-5" />
        {unread > 0 && (
          <Badge className="absolute -top-0.5 -right-0.5 h-4 min-w-4 px-1 text-[0.625rem]">
            {unread > mostCounted ? `${mostCounted}+` : unread}
          </Badge>
        )}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-120 max-w-[calc(100vw-1rem)] gap-0 p-0"
      >
        <div className="flex min-h-12 items-center justify-between gap-2 border-b px-4 py-2">
          <PopoverTitle className="flex items-center gap-2 text-base">
            Notifications
            {unread > 0 && <Badge variant="secondary">{unread} new</Badge>}
          </PopoverTitle>
          {unread > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => read({ all: true })}
            >
              <CheckCheckIcon />
              Mark all as read
            </Button>
          )}
        </div>
        {groups.length === 0 ? (
          <div className="p-4">
            <EmptyState title="Nothing new" />
          </div>
        ) : (
          <div
            className="max-h-[min(30rem,calc(100dvh-12rem))] scroll-fade-y overflow-y-auto overscroll-contain px-2 pb-2"
            onClick={() => setOpen(false)}
          >
            {groups.map(({ label, news }) => (
              <div key={label} role="list" aria-label={label}>
                <p
                  aria-hidden="true"
                  className="px-2 pt-3 pb-1 text-xs font-medium text-muted-foreground"
                >
                  {label}
                </p>
                {news.map((one) => (
                  <NewsRow key={one.id} news={one} />
                ))}
              </div>
            ))}
          </div>
        )}
        <div
          className="grid grid-cols-[1fr_auto] gap-2 border-t p-3"
          onClick={() => setOpen(false)}
        >
          <Link to="/notifications" className={link}>
            <ListIcon />
            See all notifications
          </Link>
          <Link to={pathToSettings} className={link}>
            <SettingsIcon />
            Settings
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  )
}
