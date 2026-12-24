import { UserPlusIcon, UsersIcon } from "lucide-react"
import { Link, Outlet, useLocation } from "react-router"

import { TopActions } from "@/components/top-actions"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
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

const links = [
  { to: "/", label: "Employees", icon: UsersIcon },
  { to: "/employees/new", label: "New employee", icon: UserPlusIcon },
]

function AppMenu() {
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
      <SidebarFooter className="px-4 py-3 text-xs text-muted-foreground">
        Sample screens. Everyone here is made up.
      </SidebarFooter>
    </Sidebar>
  )
}

export function AppLayout() {
  const { pathname } = useLocation()
  const title =
    links.find((link) => link.to === pathname)?.label ?? "Employee details"

  return (
    <SidebarProvider>
      <AppMenu />
      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-10 flex h-12 items-center gap-2 border-b bg-background px-3">
          <SidebarTrigger />
          <h1 className="truncate text-sm font-medium">{title}</h1>
          <TopActions />
        </header>
        <div className="flex flex-col gap-3 p-3 md:p-4">
          <Outlet />
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}
