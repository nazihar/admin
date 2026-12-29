import { useQuery } from "@tanstack/react-query"
import {
  BellIcon,
  CalendarDaysIcon,
  ChevronRightIcon,
  ClockIcon,
  FilePenLineIcon,
  FileTextIcon,
  GaugeIcon,
  HistoryIcon,
  KeyRoundIcon,
  LayoutTemplateIcon,
  ListIcon,
  TextCursorInputIcon,
} from "lucide-react"
import { Link, Navigate, Outlet, useLocation } from "react-router"

import { RowList } from "@/components/row-list"
import { PageHeader } from "@/components/page-header"
import { LoadProblem } from "@/components/load-problem"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"
import { useMediaQuery } from "@/hooks/use-media-query"
import { meQuery, Refused } from "@/lib/api"
import type { Me } from "../../shared/employees"

const hrParts = [
  {
    to: "/settings/lists",
    title: "Company lists",
    icon: ListIcon,
    about: "Departments, designations, locations and equipment types",
  },
  {
    to: "/settings/fields",
    title: "Custom fields",
    icon: TextCursorInputIcon,
    about: "Extra details on every employee's record",
  },
  {
    to: "/settings/leave",
    title: "Leave",
    icon: CalendarDaysIcon,
    about: "Leave types, weekend and holidays",
  },
  {
    to: "/settings/attendance",
    title: "Attendance",
    icon: ClockIcon,
    about: "Shifts, working hours and the device",
  },
  {
    to: "/settings/letters",
    title: "Letters",
    icon: FileTextIcon,
    about: "Templates, such as for an appointment letter",
  },
]
const adminParts = [
  {
    to: "/users",
    title: "Users",
    icon: KeyRoundIcon,
    about: "Who can sign in, and their roles",
  },
  {
    to: "/settings/notifications",
    title: "Notifications",
    icon: BellIcon,
    about: "What is emailed, and how many emails went out",
  },
  {
    to: "/settings/templates",
    title: "Project templates",
    icon: LayoutTemplateIcon,
    about: "Tasks that a new project can start with",
  },
  {
    to: "/settings/memos",
    title: "Memo templates",
    icon: FilePenLineIcon,
    about: "Memos that people can start a new one from",
  },
  {
    to: "/activity",
    title: "Activity",
    icon: HistoryIcon,
    about: "Who changed or opened what",
  },
  {
    to: "/usage",
    title: "Limits and backups",
    icon: GaugeIcon,
    about: "The free plans, and last night's backup",
  },
]

const itParts = [
  {
    to: "/settings/lists",
    title: "Company lists",
    icon: ListIcon,
    about: "Types of equipment",
  },
]

/** The parts of the settings that someone's roles open. */
const groupsFor = ({ roles }: Me) => [
  ...(roles.includes("hr") ? [{ label: "HR", parts: hrParts }] : []),
  ...(roles.includes("it") && !roles.includes("hr")
    ? [{ label: "IT", parts: itParts }]
    : []),
  ...(roles.includes("admin") ? [{ label: "Admin", parts: adminParts }] : []),
]

/** Every part of the settings, with a sidebar of its own where there is room. */
export function SettingsLayout() {
  const { pathname } = useLocation()
  const { data: me } = useQuery(meQuery)

  return (
    // The sidebar floats beside the app's own one, with the same gaps.
    <div className="-m-3 flex items-start md:-m-4">
      {me && (
        <nav
          aria-label="Settings"
          className="sticky top-12 hidden h-[calc(100svh-3rem)] shrink-0 py-2 lg:block"
        >
          <Sidebar
            collapsible="none"
            className="w-52 rounded-lg shadow-sm ring-1 ring-sidebar-border"
          >
            <SidebarContent>
              {groupsFor(me).map(({ label, parts }) => (
                <SidebarGroup key={label}>
                  <SidebarGroupLabel>{label}</SidebarGroupLabel>
                  <SidebarGroupContent>
                    <SidebarMenu>
                      {parts.map(({ to, title, icon: Icon }) => {
                        const isOpen =
                          pathname === to || pathname.startsWith(`${to}/`)
                        return (
                          <SidebarMenuItem key={to}>
                            <SidebarMenuButton
                              isActive={isOpen}
                              render={
                                <Link
                                  to={to}
                                  aria-current={isOpen ? "page" : undefined}
                                />
                              }
                            >
                              <Icon />
                              <span>{title}</span>
                            </SidebarMenuButton>
                          </SidebarMenuItem>
                        )
                      })}
                    </SidebarMenu>
                  </SidebarGroupContent>
                </SidebarGroup>
              ))}
            </SidebarContent>
          </Sidebar>
        </nav>
      )}
      <div className="@container min-w-0 flex-1 p-3 md:p-4">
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
        <PageHeader page="Settings" />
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
      <PageHeader page="Settings" />
      {groups.map(({ label, parts }) => (
        <div key={label} className="flex flex-col gap-2">
          <p className="text-xs text-muted-foreground">{label}</p>
          <RowList>
            {parts.map(({ to, title, icon: Icon, about }) => (
              <div role="listitem" key={to}>
                <Item
                  variant="outline"
                  size="sm"
                  render={<Link to={to} aria-label={title} />}
                >
                  <ItemMedia variant="icon">
                    <Icon />
                  </ItemMedia>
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
          </RowList>
        </div>
      ))}
    </nav>
  )
}
