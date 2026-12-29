import { useQuery } from "@tanstack/react-query"
import { MenuIcon, PlusIcon, type LucideIcon } from "lucide-react"
import { Link, useLocation } from "react-router"

import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { usePageDrawer } from "@/hooks/use-page-drawer"
import { requestsQuery } from "@/lib/api"
import { createItemsFor } from "@/lib/create-items"
import { barLinksOf, openLinkOf, type MenuGroup } from "@/lib/menu"
import { requestTypesFor } from "@/lib/request-types"
import { waitingTasksQuery } from "@/lib/task-api"
import { cn } from "@/lib/utils"
import type { Me } from "../../shared/employees"

/**
 * The bar at the bottom of a phone, with the pages that people open most, the
 * plus and the menu. A page with a way back has its own buttons there instead.
 */
export function BottomBar({ me, groups }: { me: Me; groups: MenuGroup[] }) {
  const { pathname } = useLocation()
  const { path: pathToMenu, value: menu } = usePageDrawer("menu")
  const { path: pathToPlus } = usePageDrawer("create")
  const { data: requests } = useQuery(requestsQuery)
  const { data: tasks } = useQuery(waitingTasksQuery)

  const hasPlus =
    createItemsFor(me).length > 0 || requestTypesFor(me).length > 0
  const links = barLinksOf(groups)
  const open = openLinkOf(groups, pathname)
  // Any other page of the menu.
  const isInMenu = open !== undefined && !links.some(({ to }) => to === open)
  const counts: Record<string, number | undefined> = {
    "/tasks": tasks?.length,
    "/approvals": requests?.toDecide.length,
  }
  const place = ({ to, label, icon }: (typeof links)[number]) => (
    <Place
      key={to}
      to={to}
      label={label}
      icon={icon}
      count={counts[to]}
      isOpen={menu === null && to === open}
    />
  )

  return (
    <nav
      aria-label="Main"
      className="sticky bottom-0 z-40 flex h-18 items-center border-t bg-background px-1 group-has-data-way-back/app:hidden print:hidden"
    >
      {links.slice(0, 2).map(place)}
      {hasPlus && (
        <div className="flex flex-1 justify-center">
          <Link
            to={pathToPlus}
            aria-label="Create or request"
            className={cn(buttonVariants(), "size-13 rounded-2xl")}
          >
            <PlusIcon className="size-6" />
          </Link>
        </div>
      )}
      {links.slice(2).map(place)}
      <Place
        to={pathToMenu}
        label="Menu"
        icon={MenuIcon}
        isOpen={menu !== null || isInMenu}
      />
    </nav>
  )
}

function Place({
  to,
  label,
  icon: Icon,
  count = 0,
  isOpen,
}: {
  to: string
  label: string
  icon: LucideIcon
  /** How many wait there. */
  count?: number
  isOpen: boolean
}) {
  return (
    <Link
      to={to}
      aria-label={count > 0 ? `${label}, ${count} waiting` : label}
      aria-current={isOpen ? "page" : undefined}
      className={cn(
        "flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-lg text-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset",
        isOpen ? "font-semibold" : "text-muted-foreground"
      )}
    >
      <span
        className={cn(
          "relative flex h-8 w-14 items-center justify-center rounded-full transition-colors",
          isOpen && "bg-foreground/10"
        )}
      >
        <Icon className="size-5" />
        {count > 0 && (
          <Badge className="absolute -top-1 right-1.5 h-4 min-w-4 px-1 text-[0.625rem]">
            {count > 99 ? "99+" : count}
          </Badge>
        )}
      </span>
      {label}
    </Link>
  )
}
