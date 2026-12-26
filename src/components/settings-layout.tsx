import { useQuery } from "@tanstack/react-query"
import { ChevronRightIcon } from "lucide-react"
import { Link, Navigate, Outlet, useLocation } from "react-router"

import { Breadcrumbs } from "@/components/breadcrumbs"
import { LoadProblem } from "@/components/load-problem"
import { buttonVariants } from "@/components/ui/button"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item"
import { useMediaQuery } from "@/hooks/use-media-query"
import { meQuery, Refused } from "@/lib/api"
import { cn } from "@/lib/utils"
import type { Me } from "../../shared/employees"

const hrParts = [
  {
    to: "/settings/lists",
    title: "Company lists",
    about: "Departments, designations, locations and equipment types",
  },
  {
    to: "/settings/fields",
    title: "Custom fields",
    about: "Extra details on every employee's record",
  },
  {
    to: "/settings/leave",
    title: "Leave",
    about: "Leave types, weekend and holidays",
  },
  {
    to: "/settings/attendance",
    title: "Attendance",
    about: "Shifts, working hours and the device",
  },
  {
    to: "/settings/checklists",
    title: "Joining and leaving",
    about: "The usual tasks for each",
  },
  {
    to: "/settings/letters",
    title: "Letters",
    about: "Templates, such as for an appointment letter",
  },
]
const adminParts = [
  { to: "/users", title: "Users", about: "Who can sign in, and their roles" },
  { to: "/activity", title: "Activity", about: "Who changed or opened what" },
  {
    to: "/usage",
    title: "Limits and backups",
    about: "The free plans, and last night's backup",
  },
]

/** The parts of the settings that someone's roles open. */
const groupsFor = ({ roles }: Me) => [
  ...(roles.includes("hr") ? [{ label: "HR", parts: hrParts }] : []),
  ...(roles.includes("admin") ? [{ label: "Admin", parts: adminParts }] : []),
]

/** Every part of the settings, with a menu next to it where there is room. */
export function SettingsLayout() {
  const { pathname } = useLocation()
  const { data: me } = useQuery(meQuery)

  return (
    <div className="flex items-start gap-6">
      {me && (
        <nav
          aria-label="Settings"
          className="sticky top-16 hidden w-44 shrink-0 flex-col gap-4 lg:flex"
        >
          {groupsFor(me).map(({ label, parts }) => (
            <div key={label} className="flex flex-col gap-1">
              <p className="px-2.5 text-xs text-muted-foreground">{label}</p>
              {parts.map(({ to, title }) => {
                const isOpen = pathname === to || pathname.startsWith(`${to}/`)
                return (
                  <Link
                    key={to}
                    to={to}
                    aria-current={isOpen ? "page" : undefined}
                    className={cn(
                      buttonVariants({
                        variant: isOpen ? "secondary" : "ghost",
                      }),
                      "justify-start"
                    )}
                  >
                    {title}
                  </Link>
                )
              })}
            </div>
          ))}
        </nav>
      )}
      <div className="@container min-w-0 flex-1">
        <Outlet />
      </div>
    </div>
  )
}

/** The way into the settings: the menu itself where it has no room beside. */
export function SettingsPage() {
  const hasMenu = useMediaQuery("(min-width: 1024px)")
  const { data: me, refetch } = useQuery(meQuery)
  if (!me) return null

  const groups = groupsFor(me)
  if (groups.length === 0) {
    return (
      <>
        <Breadcrumbs page="Settings" />
        <LoadProblem
          error={new Refused({ error: "not_allowed" })}
          retry={refetch}
        />
      </>
    )
  }
  if (hasMenu) return <Navigate to={groups[0].parts[0].to} replace />

  return (
    <nav aria-label="Settings" className="flex flex-col gap-4">
      <Breadcrumbs page="Settings" />
      {groups.map(({ label, parts }) => (
        <div key={label} className="flex flex-col gap-2">
          <p className="text-xs text-muted-foreground">{label}</p>
          <ItemGroup className="gap-2">
            {parts.map(({ to, title, about }) => (
              <div role="listitem" key={to}>
                <Item
                  variant="outline"
                  size="sm"
                  render={<Link to={to} aria-label={title} />}
                >
                  <ItemContent>
                    <ItemTitle>{title}</ItemTitle>
                    <ItemDescription>{about}</ItemDescription>
                  </ItemContent>
                  <ItemActions>
                    <ChevronRightIcon className="size-4" />
                  </ItemActions>
                </Item>
              </div>
            ))}
          </ItemGroup>
        </div>
      ))}
    </nav>
  )
}
