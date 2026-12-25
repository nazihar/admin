import { useQuery } from "@tanstack/react-query"
import {
  CalendarDaysIcon,
  ClockIcon,
  GaugeIcon,
  HistoryIcon,
  HouseIcon,
  InboxIcon,
  KeyRoundIcon,
  LaptopIcon,
  ListChecksIcon,
  SettingsIcon,
  UserPlusIcon,
  UsersIcon,
} from "lucide-react"
import { Link, Navigate, Outlet, useLocation } from "react-router"

import { LoadProblem } from "@/components/load-problem"
import { TopActions } from "@/components/top-actions"
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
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
import type { Me } from "../../shared/employees"

function linksFor({ roles, employee }: Me) {
  const isHr = roles.includes("hr")
  const links = [
    { to: "/", label: "Home", icon: HouseIcon },
    {
      to: "/employees",
      label: isHr ? "Employees" : "Directory",
      icon: UsersIcon,
    },
    isHr && { to: "/employees/new", label: "New employee", icon: UserPlusIcon },
    employee && { to: "/leave", label: "Leave", icon: CalendarDaysIcon },
    employee && { to: "/attendance", label: "Attendance", icon: ClockIcon },
    { to: "/requests", label: "Requests", icon: InboxIcon },
    isHr && { to: "/checklists", label: "Checklists", icon: ListChecksIcon },
    roles.includes("admin") && {
      to: "/users",
      label: "Users",
      icon: KeyRoundIcon,
    },
    roles.includes("admin") && {
      to: "/activity",
      label: "Activity",
      icon: HistoryIcon,
    },
    roles.includes("admin") && {
      to: "/usage",
      label: "Limits and backups",
      icon: GaugeIcon,
    },
    isHr && { to: "/equipment", label: "Equipment", icon: LaptopIcon },
    isHr && { to: "/settings", label: "Settings", icon: SettingsIcon },
  ]
  return links.filter((link) => link !== false && link !== null)
}

/** For pages that are not in the menu, by how their address starts. */
const otherTitles = [
  ["/requests/", "Request"],
  ["/checklists/", "Checklist"],
  ["/tasks/", "Task"],
  ["/equipment/", "Equipment"],
  ["/leave/new", "Request leave"],
  ["/leave/balances", "Leave balances"],
  ["/leave/calendar", "Leave calendar"],
  ["/attendance/change", "Ask for a change"],
  ["/attendance/report", "Attendance report"],
  ["/attendance/team", "Team attendance"],
  ["/users/", "User"],
  ["/settings/fields/", "Custom field"],
  ["/settings/leave", "Leave settings"],
  ["/settings/attendance", "Attendance settings"],
  ["/settings/letters", "Letters"],
  ["/letters/", "Letter"],
  ["/settings/checklists", "Joining and leaving"],
  ["/employees/export", "Export employees"],
  ["/employees/import", "Import employees"],
  ["/employees/", "Employee details"],
]

function AppMenu({ links }: { links: ReturnType<typeof linksFor> }) {
  const { pathname } = useLocation()
  const { setOpenMobile } = useSidebar()

  return (
    <Sidebar>
      <SidebarHeader className="px-4 py-3 text-sm font-medium">
        Admin
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {links.map(({ to, label, icon: Icon }) => (
                <SidebarMenuItem key={to}>
                  <SidebarMenuButton
                    isActive={pathname === to}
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
      </SidebarContent>
    </Sidebar>
  )
}

export function AppLayout() {
  const { pathname, search } = useLocation()
  const { data: me, error, refetch } = useQuery(meQuery)

  if (error instanceof Refused && error.code === "not_signed_in") {
    return <Navigate to="/sign-in" replace state={pathname + search} />
  }
  if (error) return <LoadProblem error={error} retry={refetch} />
  if (!me) return null

  const links = linksFor(me)
  const title =
    links.find((link) => link.to === pathname)?.label ??
    otherTitles.find(([start]) => pathname.startsWith(start))?.[1]

  return (
    <SidebarProvider>
      <AppMenu links={links} />
      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-10 flex h-12 items-center gap-2 border-b bg-background px-3 print:hidden">
          <SidebarTrigger />
          <h1 className="truncate text-sm font-medium">{title}</h1>
          <TopActions me={me} />
        </header>
        <div className="flex flex-col gap-3 p-3 md:p-4">
          <Outlet />
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}
