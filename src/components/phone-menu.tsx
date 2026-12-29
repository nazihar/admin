import {
  BellIcon,
  ChevronRightIcon,
  LogOutIcon,
  MonitorIcon,
  MoonIcon,
  SignatureIcon,
  SmartphoneIcon,
  SunIcon,
} from "lucide-react"
import { Link, useNavigate } from "react-router"

import { LinkTiles } from "@/components/link-tiles"
import { Modal } from "@/components/modal"
import { PersonAvatar } from "@/components/person"
import { useTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { usePageDrawer, usePhoneDrawer } from "@/hooks/use-page-drawer"
import { useSignOut } from "@/lib/api"
import { useInstall } from "@/lib/install"
import type { MenuGroup } from "@/lib/menu"
import type { Me } from "../../shared/employees"

/**
 * The menu of a phone: the person, the same links as in the sidebar of a
 * computer, and what the user menu and the theme switcher hold there.
 */
export function PhoneMenu({ me, groups }: { me: Me; groups: MenuGroup[] }) {
  const { value, page, onClosed } = usePhoneDrawer("menu")
  const { path: pathToSignature } = usePageDrawer("signature")
  const { path: pathToNotifications } = usePageDrawer("notifications")
  const { theme, setTheme } = useTheme()
  const { install } = useInstall()
  const navigate = useNavigate()
  const { mutate: signOut } = useSignOut()
  if (value === null) return null

  return (
    <Modal title="Menu" parent={page} onClosed={onClosed}>
      <Profile me={me} />
      {groups
        .filter(({ links }) => links.length > 0)
        .map(({ label, links }) => (
          <LinkTiles key={label} label={label || undefined} links={links} />
        ))}
      <LinkTiles
        label="This app"
        links={[
          ...(me.employee
            ? [
                {
                  to: pathToSignature,
                  label: "My signature",
                  icon: SignatureIcon,
                },
              ]
            : []),
          {
            to: pathToNotifications,
            label: "Notification settings",
            icon: BellIcon,
          },
        ]}
      >
        {install && (
          <Button
            variant="outline"
            className="h-11"
            onClick={() => void install()}
          >
            <SmartphoneIcon />
            Install the app
          </Button>
        )}
        <Tabs value={theme} onValueChange={setTheme}>
          <TabsList aria-label="Theme" className="h-11! w-full">
            <TabsTrigger value="light">
              <SunIcon />
              Light
            </TabsTrigger>
            <TabsTrigger value="dark">
              <MoonIcon />
              Dark
            </TabsTrigger>
            <TabsTrigger value="system">
              <MonitorIcon />
              System
            </TabsTrigger>
          </TabsList>
        </Tabs>
        <Button
          variant="outline"
          className="h-11"
          onClick={() =>
            signOut(undefined, { onSuccess: () => navigate("/sign-in") })
          }
        >
          <LogOutIcon />
          Sign out
        </Button>
      </LinkTiles>
    </Modal>
  )
}

function Profile({ me: { employee, email } }: { me: Me }) {
  const name = employee?.fullName ?? email

  return (
    <Item
      variant="outline"
      className="flex-nowrap"
      render={
        employee ? (
          <Link to={`/employees/${employee.code}`} replace />
        ) : undefined
      }
    >
      <ItemMedia>
        <PersonAvatar name={name} code={employee?.code} size="lg" />
      </ItemMedia>
      <ItemContent className="min-w-0">
        <ItemTitle>{name}</ItemTitle>
        <ItemDescription>
          {employee ? "My profile" : "No employee record"}
        </ItemDescription>
      </ItemContent>
      {employee && (
        <ItemActions>
          <ChevronRightIcon className="size-4 text-muted-foreground" />
        </ItemActions>
      )}
    </Item>
  )
}
