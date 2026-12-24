import { useQuery } from "@tanstack/react-query"
import {
  HouseIcon,
  InboxIcon,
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

const home = { to: "/", label: "Home", icon: HouseIcon }
const requests = { to: "/requests", label: "Requests", icon: InboxIcon }

function linksFor(me: Me) {
  return me.roles.includes("hr")
    ? [
        home,
        { to: "/employees", label: "Employees", icon: UsersIcon },
        { to: "/employees/new", label: "New employee", icon: UserPlusIcon },
        requests,
        { to: "/settings", label: "Settings", icon: SettingsIcon },
      ]
    : [
        home,
        { to: "/employees", label: "Directory", icon: UsersIcon },
        requests,
      ]
}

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
  const { pathname } = useLocation()
  const { data: me, error, refetch } = useQuery(meQuery)

  if (error instanceof Refused && error.code === "not_signed_in") {
    return <Navigate to="/sign-in" replace />
  }
  if (error) return <LoadProblem error={error} retry={refetch} />
  if (!me) return null

  const links = linksFor(me)
  const title =
    links.find((link) => link.to === pathname)?.label ??
    (pathname.startsWith("/requests/") ? "Request" : "Employee details")

  return (
    <SidebarProvider>
      <AppMenu links={links} />
      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-10 flex h-12 items-center gap-2 border-b bg-background px-3">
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
