import { useState } from "react"
import {
  BellIcon,
  CheckCheckIcon,
  LaptopIcon,
  ListIcon,
  MegaphoneIcon,
  SettingsIcon,
} from "lucide-react"
import { Link } from "react-router"

import { EmptyState } from "@/components/empty-state"
import { PersonAvatar } from "@/components/person"
import { StatusBadge } from "@/components/status-badge"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover"
import type { Status } from "@/lib/status"
import { cn } from "cn"

type News = {
  id: number
  who?: string
  icon?: typeof BellIcon
  /** After the name. */
  text: string
  detail: string
  at: string
  status?: Status
  isNew?: boolean
}

const today: News[] = [
  {
    id: 1,
    who: "Babul Example",
    text: "asked for casual leave",
    detail: "29 to 30 December 2026",
    at: "12 min ago",
    status: "pending",
    isNew: true,
  },
  {
    id: 2,
    who: "Hasan Dummyname",
    text: "asks you to sign a memo",
    detail: "Made-up budget for the sales trip",
    at: "40 min ago",
    isNew: true,
  },
  {
    id: 3,
    who: "Farid Specimen",
    text: "gave you an urgent task",
    detail: "Send the made-up salary sheet to the bank",
    at: "1 hour ago",
    status: "urgent",
    isNew: true,
  },
  {
    id: 4,
    icon: MegaphoneIcon,
    text: "New notice from HR",
    detail: "Office closed on 1 January",
    at: "3 hours ago",
    isNew: true,
  },
  {
    id: 5,
    who: "Esha Demo",
    text: "approved your work from home",
    detail: "31 December 2026",
    at: "4 hours ago",
    status: "approved",
  },
]
const earlier: News[] = [
  {
    id: 6,
    who: "Dipu Placeholder",
    text: "named you in a comment",
    detail: "Order chairs for the meeting room",
    at: "Yesterday",
  },
  {
    id: 7,
    icon: LaptopIcon,
    text: "Equipment recorded in your name",
    detail: "Laptop IT-014",
    at: "Yesterday",
  },
  {
    id: 8,
    who: "Champa Testwala",
    text: "returned your memo",
    detail: "Made-up new printer",
    at: "26 December",
    status: "returned",
  },
]

function Row({ news, isNew }: { news: News; isNew: boolean }) {
  return (
    <Link
      to="/"
      role="listitem"
      className="flex items-start gap-3 rounded-md px-2 py-2.5 transition-colors outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      {news.who ? (
        <PersonAvatar name={news.who} code={null} />
      ) : (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted">
          {news.icon && <news.icon className="size-4" />}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block leading-snug">
          {news.who && <span className="font-medium">{news.who} </span>}
          <span className={news.who ? undefined : "font-medium"}>
            {news.text}
          </span>
        </span>
        <span className="mt-0.5 block text-muted-foreground">
          {news.detail}
        </span>
        <span className="mt-1.5 flex items-center gap-2 text-xs text-muted-foreground">
          {news.status && <StatusBadge status={news.status} />}
          {news.at}
        </span>
      </span>
      <span
        className={cn(
          "mt-1.5 size-2 shrink-0 rounded-full",
          isNew && "bg-blue-500"
        )}
      >
        {isNew && <span className="sr-only">New</span>}
      </span>
    </Link>
  )
}

export function NotificationTray() {
  const [open, setOpen] = useState(false)
  const isEmpty = new URLSearchParams(location.search).has("empty")
  const [allRead, setAllRead] = useState(false)
  const groups = isEmpty
    ? []
    : [
        { label: "Today", list: today },
        { label: "Earlier", list: earlier },
      ]
  const many = isEmpty || allRead ? 0 : today.filter((n) => n.isNew).length

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            size="icon"
            className="relative"
            aria-label={
              many > 0 ? `Notifications, ${many} new` : "Notifications"
            }
          />
        }
      >
        <BellIcon />
        {many > 0 && (
          <Badge className="absolute -top-0.5 -right-0.5 h-4 min-w-4 px-1 text-[0.625rem]">
            {many}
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
            {many > 0 && <Badge variant="secondary">{many} new</Badge>}
          </PopoverTitle>
          {many > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setAllRead(true)}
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
          <div className="max-h-[min(30rem,calc(100dvh-12rem))] scroll-fade-y overflow-y-auto overscroll-contain px-2 pb-2">
            {groups.map(({ label, list }) => (
              <div key={label} role="list" aria-label={label}>
                <p className="px-2 pt-3 pb-1 text-xs font-medium text-muted-foreground">
                  {label}
                </p>
                {list.map((news) => (
                  <Row
                    key={news.id}
                    news={news}
                    isNew={!allRead && !!news.isNew}
                  />
                ))}
              </div>
            ))}
          </div>
        )}
        <div className="grid grid-cols-[1fr_auto] gap-2 border-t p-3">
          <Link to="/" className={cn(buttonVariants({ variant: "outline" }))}>
            <ListIcon />
            See all notifications
          </Link>
          <Link to="/" className={cn(buttonVariants({ variant: "outline" }))}>
            <SettingsIcon />
            Settings
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  )
}
