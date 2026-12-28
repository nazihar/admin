import { Fragment } from "react"
import {
  BellIcon,
  LogOutIcon,
  MonitorIcon,
  MoonIcon,
  PlusIcon,
  SignatureIcon,
  SunIcon,
  UserIcon,
} from "lucide-react"
import { Link, useNavigate } from "react-router"

import { NotificationTray } from "@/components/notification-tray"
import { PersonAvatar } from "@/components/person"
import { useTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useNewRequest } from "@/hooks/use-new-request"
import { usePageDrawer } from "@/hooks/use-page-drawer"
import { useSignOut } from "@/lib/api"
import { requestTypesFor } from "@/lib/request-types"
import type { Me } from "../../shared/employees"

/** Opens the form of any kind of request, over the page that is open. */
function QuickRequest({ me }: { me: Me }) {
  const { pathTo } = useNewRequest()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="outline" size="icon" aria-label="New request" />
        }
      >
        <PlusIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        {requestTypesFor(me).map(({ label, types }, index) => (
          <Fragment key={label}>
            {index > 0 && <DropdownMenuSeparator />}
            <DropdownMenuGroup>
              <DropdownMenuLabel>{label}</DropdownMenuLabel>
              {types.map((type) => (
                <DropdownMenuItem
                  key={type.id}
                  render={
                    <Link
                      to={type.form === null ? type.page : pathTo(type.id)}
                    />
                  }
                >
                  <type.icon />
                  {type.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function ThemeSwitcher() {
  const { theme, setTheme } = useTheme()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="outline" size="icon" aria-label="Theme" />}
      >
        <SunIcon className="dark:hidden" />
        <MoonIcon className="hidden dark:block" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup value={theme} onValueChange={setTheme}>
          <DropdownMenuRadioItem value="light">
            <SunIcon />
            Light
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark">
            <MoonIcon />
            Dark
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="system">
            <MonitorIcon />
            System
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function UserMenu({ me }: { me: Me }) {
  const name = me.employee?.fullName ?? me.email
  const navigate = useNavigate()
  const { mutate: signOut } = useSignOut()
  const { path: pathToSignature } = usePageDrawer("signature")
  const { path: pathToNotifications } = usePageDrawer("notifications")

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            size="icon"
            className="rounded-full"
            aria-label="Your account"
          />
        }
      >
        <PersonAvatar name={name} code={me.employee?.code} className="size-7" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center gap-2">
            <PersonAvatar name={name} code={me.employee?.code} />
            <span className="min-w-0">
              <span className="block truncate text-sm text-foreground">
                {name}
              </span>
              <span className="block truncate font-normal">{me.email}</span>
            </span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          {me.employee && (
            <DropdownMenuItem
              render={<Link to={`/employees/${me.employee.code}`} />}
            >
              <UserIcon />
              My profile
            </DropdownMenuItem>
          )}
          {me.employee && (
            <DropdownMenuItem render={<Link to={pathToSignature} />}>
              <SignatureIcon />
              My signature
            </DropdownMenuItem>
          )}
          <DropdownMenuItem render={<Link to={pathToNotifications} />}>
            <BellIcon />
            Notifications
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() =>
              signOut(undefined, { onSuccess: () => navigate("/sign-in") })
            }
          >
            <LogOutIcon />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function TopActions({ me }: { me: Me }) {
  return (
    <div className="ml-auto flex items-center gap-1">
      {me.employee && <QuickRequest me={me} />}
      <ThemeSwitcher />
      <NotificationTray />
      <UserMenu me={me} />
    </div>
  )
}
