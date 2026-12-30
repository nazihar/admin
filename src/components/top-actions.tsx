import { Fragment } from "react"
import {
  LogOutIcon,
  MonitorIcon,
  MonitorSmartphoneIcon,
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
import { createItemsFor } from "@/lib/create-items"
import { useInstall } from "@/lib/install"
import { requestTypesFor } from "@/lib/request-types"
import type { Me } from "../../shared/employees"

/** Makes something new, or opens any kind of request over the open page. */
function QuickCreate({ me }: { me: Me }) {
  const { pathTo } = useNewRequest()
  const createItems = createItemsFor(me)
  const requestGroups = requestTypesFor(me)
  if (createItems.length === 0 && requestGroups.length === 0) return null

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            size="icon"
            aria-label="Create or request"
          />
        }
      >
        <PlusIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        {createItems.length > 0 && (
          <DropdownMenuGroup>
            <DropdownMenuLabel>Create</DropdownMenuLabel>
            {createItems.map(({ to, label, icon: Icon }) => (
              <DropdownMenuItem key={to} render={<Link to={to} />}>
                <Icon />
                {label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        )}
        {requestGroups.map(({ label, types }, index) => (
          <Fragment key={label}>
            {(index > 0 || createItems.length > 0) && <DropdownMenuSeparator />}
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
  const { install } = useInstall()
  const { path: pathToSignature } = usePageDrawer("signature")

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
          {install && (
            <DropdownMenuItem onClick={() => void install()}>
              <MonitorSmartphoneIcon />
              Install the app
            </DropdownMenuItem>
          )}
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
      <QuickCreate me={me} />
      <ThemeSwitcher />
      <NotificationTray />
      <UserMenu me={me} />
    </div>
  )
}
