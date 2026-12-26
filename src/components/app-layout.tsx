import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import {
  CalendarCheckIcon,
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

import { BreadcrumbPlace } from "@/components/breadcrumbs"
import { LoadProblem } from "@/components/load-problem"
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
import type { Me } from "../../shared/employees"

/** The pages of the menu, in groups. Most people see only the first. */
function menuFor({ roles, employee }: Me) {
  const isHr = roles.includes("hr")
  const everyone = [
    { to: "/", label: "Home", icon: HouseIcon },
    {
      to: "/employees",
      label: isHr ? "Employees" : "Directory",
      icon: UsersIcon,
    },
    employee && { to: "/leave", label: "Leave", icon: CalendarDaysIcon },
    employee && { to: "/attendance", label: "Attendance", icon: ClockIcon },
    { to: "/requests", label: "Requests", icon: InboxIcon },
  ].filter((link) => link !== null)
  const hr = [
    { to: "/employees/new", label: "New employee", icon: UserPlusIcon },
    { to: "/leave/balances", label: "Leave balances", icon: CalendarCheckIcon },
    { to: "/checklists", label: "Checklists", icon: ListChecksIcon },
    { to: "/equipment", label: "Equipment", icon: LaptopIcon },
    { to: "/settings", label: "Settings", icon: SettingsIcon },
  ]
  const admin = [
    { to: "/users", label: "Users", icon: KeyRoundIcon },
    { to: "/activity", label: "Activity", icon: HistoryIcon },
    { to: "/usage", label: "Limits and backups", icon: GaugeIcon },
  ]
  return [
    { label: null, links: everyone },
    ...(isHr ? [{ label: "HR", links: hr }] : []),
    ...(roles.includes("admin") ? [{ label: "Admin", links: admin }] : []),
  ]
}

function AppMenu({ groups }: { groups: ReturnType<typeof menuFor> }) {
  const { pathname } = useLocation()
  const { setOpenMobile } = useSidebar()
  // A page that is not in the menu belongs to the link its address starts with.
  const openLink = groups
    .flatMap(({ links }) => links.map(({ to }) => to))
    .filter((to) => pathname === to || pathname.startsWith(`${to}/`))
    .sort((one, other) => other.length - one.length)
    .at(0)

  return (
    <Sidebar>
      <SidebarHeader className="px-4 py-3 text-sm font-medium">
        Admin
      </SidebarHeader>
      <SidebarContent>
        {groups.map((group) => (
          <SidebarGroup key={group.label}>
            {group.label && (
              <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            )}
            <SidebarGroupContent>
              <SidebarMenu>
                {group.links.map(({ to, label, icon: Icon }) => (
                  <SidebarMenuItem key={to}>
                    <SidebarMenuButton
                      isActive={to === openLink}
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

export function AppLayout() {
  const { pathname, search } = useLocation()
  const { data: me, error, refetch } = useQuery(meQuery)
  const [place, setPlace] = useState<HTMLElement | null>(null)

  if (error instanceof Refused && error.code === "not_signed_in") {
    return <Navigate to="/sign-in" replace state={pathname + search} />
  }
  if (error) return <LoadProblem error={error} retry={refetch} />
  if (!me) return null

  return (
    <SidebarProvider>
      <AppMenu groups={menuFor(me)} />
      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-10 flex h-12 items-center gap-2 border-b bg-background px-3 print:hidden">
          <SidebarTrigger />
          <Separator
            orientation="vertical"
            className="mr-1 data-vertical:h-4 data-vertical:self-auto"
          />
          <div ref={setPlace} className="min-w-0 flex-1" />
          <TopActions me={me} />
        </header>
        <div className="flex flex-col gap-4 p-3 md:p-4">
          <BreadcrumbPlace value={place}>
            <Outlet />
          </BreadcrumbPlace>
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}
