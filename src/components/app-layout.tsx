import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Link, Navigate, Outlet, useLocation } from "react-router"

import { BottomBar } from "@/components/bottom-bar"
import { LoadProblem } from "@/components/load-problem"
import { LogoMark } from "@/components/logo"
import { NotificationTray } from "@/components/notification-tray"
import { PagePlaces } from "@/components/page-places"
import { PhoneMenu } from "@/components/phone-menu"
import { PhonePlus } from "@/components/phone-plus"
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
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar"
import { useIsPhone } from "@/hooks/use-is-phone"
import {
  nameWithCount,
  shortCount,
  useWaitingCounts,
} from "@/hooks/use-waiting-counts"
import { meQuery, Refused } from "@/lib/api"
import { useConverterCheck } from "@/lib/converter-files"
import { menuFor, openLinkOf, type MenuGroup } from "@/lib/menu"
import { NewRequest } from "@/pages/new-request"
import { OwnNotificationsDrawer } from "@/components/own-notifications-drawer"
import { OwnSignatureDrawer } from "@/pages/own-signature"
import { appName } from "../../shared/brand"

function AppMenu({ groups }: { groups: MenuGroup[] }) {
  const { pathname } = useLocation()
  const { setOpenMobile } = useSidebar()
  const openLink = openLinkOf(groups, pathname)
  const counts = useWaitingCounts(groups)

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
                {links.map(({ to, label, icon: Icon }) => {
                  const count = counts[to] ?? 0
                  const name = nameWithCount(label, count)
                  return (
                    <SidebarMenuItem key={to}>
                      <SidebarMenuButton
                        isActive={to === openLink}
                        tooltip={name ?? label}
                        render={
                          <Link
                            to={to}
                            aria-label={name}
                            onClick={() => setOpenMobile(false)}
                          />
                        }
                      >
                        <Icon />
                        <span>{label}</span>
                      </SidebarMenuButton>
                      {count > 0 && (
                        // In the colors of the count in a phone's bar.
                        <SidebarMenuBadge
                          aria-hidden
                          className="rounded-full bg-primary text-primary-foreground peer-hover/menu-button:text-primary-foreground peer-data-active/menu-button:text-primary-foreground"
                        >
                          {shortCount(count)}
                        </SidebarMenuBadge>
                      )}
                    </SidebarMenuItem>
                  )
                })}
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
  const isPhone = useIsPhone()
  const [title, setTitle] = useState<HTMLElement | null>(null)
  const [more, setMore] = useState<HTMLElement | null>(null)
  const [bottom, setBottom] = useState<HTMLElement | null>(null)
  const places = useMemo(() => ({ title, more, bottom }), [title, more, bottom])
  useConverterCheck(me?.writesMemos ?? false)

  if (error instanceof Refused && error.code === "not_signed_in") {
    return <Navigate to="/sign-in" replace state={pathname + search} />
  }
  if (error) return <LoadProblem error={error} retry={refetch} />
  if (!me) return null

  const groups = menuFor(me)

  return (
    <SidebarProvider defaultOpen={!wasMinimized()}>
      {!isPhone && <AppMenu groups={groups} />}
      <SidebarInset className="group/app min-w-0">
        {/* Above everything that scrolls under it, and below drawers and menus. */}
        <header className="sticky top-0 z-40 flex h-12 items-center gap-2 border-b bg-background px-3 max-md:h-14 print:hidden">
          {!isPhone && (
            <>
              <SidebarTrigger variant="outline" size="icon" />
              <Separator
                orientation="vertical"
                className="mr-1 data-vertical:h-4 data-vertical:self-auto"
              />
            </>
          )}
          <div ref={setTitle} className="min-w-0 flex-1" />
          <div ref={setMore} className="empty:hidden" />
          {isPhone ? (
            <div className="group-has-data-way-back/app:hidden">
              <NotificationTray />
            </div>
          ) : (
            <TopActions me={me} />
          )}
        </header>
        <div className="@container flex flex-col gap-4 p-3 max-md:grow md:p-4">
          <PagePlaces value={places}>
            <Outlet />
          </PagePlaces>
        </div>
        <div ref={setBottom} className="sticky bottom-0 z-40 print:hidden" />
        {isPhone && <BottomBar me={me} groups={groups} />}
      </SidebarInset>
      {isPhone && (
        <>
          <PhonePlus me={me} />
          <PhoneMenu me={me} groups={groups} />
        </>
      )}
      <NewRequest me={me} />
      <OwnSignatureDrawer me={me} />
      <OwnNotificationsDrawer />
    </SidebarProvider>
  )
}
