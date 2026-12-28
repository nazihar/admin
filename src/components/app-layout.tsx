import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import {
  CalendarClockIcon,
  CalendarDaysIcon,
  CalendarRangeIcon,
  ClockIcon,
  FileSignatureIcon,
  FolderKanbanIcon,
  HouseIcon,
  InboxIcon,
  LaptopIcon,
  ListTodoIcon,
  SendIcon,
  SettingsIcon,
  SquareCheckBigIcon,
  UsersIcon,
  WrenchIcon,
} from "lucide-react"
import { Link, Navigate, Outlet, useLocation } from "react-router"

import { BreadcrumbPlace } from "@/components/breadcrumbs"
import { LoadProblem } from "@/components/load-problem"
import { LogoMark } from "@/components/logo"
import { TopActions } from "@/components/top-actions"
import { Separator } from "@/components/ui/separator"
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar"
import { meQuery, Refused } from "@/lib/api"
import { useConverterCheck } from "@/lib/converter-files"
import { NewRequest } from "@/pages/new-request"
import { OwnNotificationsDrawer } from "@/components/own-notifications-drawer"
import { OwnSignatureDrawer } from "@/pages/own-signature"
import { appName } from "../../shared/brand"
import type { Me } from "../../shared/employees"

/**
 * The pages of the menu. "My" pages hold only the person's own things. The
 * groups under them are for looking after others, so most people have none.
 */
function menuFor({ roles, employee, isManager, handlesOffice }: Me) {
  const isHr = roles.includes("hr")
  const isIt = roles.includes("it")
  const isAdmin = roles.includes("admin")
  const own = [
    { to: "/", label: "Home", icon: HouseIcon },
    ...(employee
      ? [
          { to: "/attendance", label: "My attendance", icon: ClockIcon },
          { to: "/leave", label: "My leave", icon: CalendarDaysIcon },
          { to: "/requests", label: "My requests", icon: SendIcon },
          { to: "/tasks", label: "My tasks", icon: SquareCheckBigIcon },
          { to: "/projects", label: "Projects", icon: FolderKanbanIcon },
          { to: "/memos", label: "Memos", icon: FileSignatureIcon },
        ]
      : []),
    { to: "/employees", label: "Employees", icon: UsersIcon },
  ]
  const approvals = { to: "/approvals", label: "Approvals", icon: InboxIcon }
  const teamTasks = isManager
    ? [{ to: "/tasks/team", label: "Team tasks", icon: ListTodoIcon }]
    : []
  const equipment = { to: "/equipment", label: "Equipment", icon: LaptopIcon }
  const office = {
    to: "/office-requests",
    label: "Office requests",
    icon: WrenchIcon,
  }
  const settings = { to: "/settings", label: "Settings", icon: SettingsIcon }
  const groups = [{ label: "", links: own }]

  if (isHr) {
    groups.push({
      label: "HR",
      links: [
        approvals,
        {
          to: "/attendance/team",
          label: "Attendance",
          icon: CalendarClockIcon,
        },
        { to: "/leave/team", label: "Leave", icon: CalendarRangeIcon },
        ...teamTasks,
        ...(handlesOffice && !isIt ? [office] : []),
        ...(isIt ? [] : [equipment]),
      ],
    })
  } else if (isManager) {
    groups.push({
      label: "My team",
      links: [
        approvals,
        {
          to: "/attendance/team",
          label: "Team attendance",
          icon: CalendarClockIcon,
        },
        { to: "/leave/team", label: "Team leave", icon: CalendarRangeIcon },
        ...teamTasks,
      ],
    })
  }
  if (isIt) groups.push({ label: "IT", links: [office, equipment] })
  if (isAdmin && !isHr) {
    // Requests of people in HR come to an admin, also to one without a team.
    groups.push({
      label: "Admin",
      links: [...(isManager ? [] : [approvals]), ...(isIt ? [] : [equipment])],
    })
  }
  // The last link of the last group.
  if (isHr || isIt || isAdmin) groups.at(-1)?.links.push(settings)
  return groups
}

/** These are parts of the settings with an address of their own. */
const inSettings = ["/users", "/activity", "/usage"]

const isWithin = (pathname: string, to: string) =>
  pathname === to || pathname.startsWith(`${to}/`)

function AppMenu({ groups }: { groups: ReturnType<typeof menuFor> }) {
  const { pathname } = useLocation()
  const { setOpenMobile } = useSidebar()
  const shown = inSettings.some((to) => isWithin(pathname, to))
    ? "/settings"
    : // Opened from the home page, and not in the menu.
      ["/home", "/away", "/notices"].some((to) => isWithin(pathname, to))
      ? "/"
      : pathname
  // A page that is not in the menu belongs to the link its address starts with.
  const openLink = groups
    .flatMap(({ links }) => links.map(({ to }) => to))
    .filter((to) => isWithin(shown, to))
    .sort((one, other) => other.length - one.length)
    .at(0)

  return (
    <Sidebar variant="floating" collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              render={<Link to="/" onClick={() => setOpenMobile(false)} />}
            >
              <span className="flex size-8 shrink-0 items-center justify-center">
                <LogoMark className="h-6 w-auto!" />
              </span>
              <span className="font-medium">{appName}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {groups.map(({ label, links }) => (
          <SidebarGroup key={label}>
            {label && <SidebarGroupLabel>{label}</SidebarGroupLabel>}
            <SidebarGroupContent>
              <SidebarMenu>
                {links.map(({ to, label, icon: Icon }) => (
                  <SidebarMenuItem key={to}>
                    <SidebarMenuButton
                      isActive={to === openLink}
                      tooltip={label}
                      render={
                        <Link to={to} onClick={() => setOpenMobile(false)} />
                      }
                    >
                      <Icon />
                      <span>{label}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
    </Sidebar>
  )
}

/** The sidebar itself saves this, but leaves it to the page to read it. */
const wasMinimized = () =>
  document.cookie.split("; ").includes("sidebar_state=false")

export function AppLayout() {
  const { pathname, search } = useLocation()
  const { data: me, error, refetch } = useQuery(meQuery)
  const [place, setPlace] = useState<HTMLElement | null>(null)
  useConverterCheck(me?.writesMemos ?? false)

  if (error instanceof Refused && error.code === "not_signed_in") {
    return <Navigate to="/sign-in" replace state={pathname + search} />
  }
  if (error) return <LoadProblem error={error} retry={refetch} />
  if (!me) return null

  return (
    <SidebarProvider defaultOpen={!wasMinimized()}>
      <AppMenu groups={menuFor(me)} />
      <SidebarInset className="min-w-0">
        {/* Above everything that scrolls under it, and below drawers and menus. */}
        <header className="sticky top-0 z-40 flex h-12 items-center gap-2 border-b bg-background px-3 print:hidden">
          <SidebarTrigger variant="outline" size="icon" />
          <Separator
            orientation="vertical"
            className="mr-1 data-vertical:h-4 data-vertical:self-auto"
          />
          <div ref={setPlace} className="min-w-0 flex-1" />
          <TopActions me={me} />
        </header>
        <div className="@container flex flex-col gap-4 p-3 md:p-4">
          <BreadcrumbPlace value={place}>
            <Outlet />
          </BreadcrumbPlace>
        </div>
      </SidebarInset>
      <NewRequest me={me} />
      <OwnSignatureDrawer me={me} />
      <OwnNotificationsDrawer />
    </SidebarProvider>
  )
}
