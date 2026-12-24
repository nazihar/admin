import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { BellIcon, LogOutIcon, MoonIcon, SunIcon, UserIcon } from "lucide-react"
import { Link } from "react-router"

import { PersonAvatar } from "@/components/person"
import { PersonItem } from "@/components/person-item"
import { RequestItem } from "@/components/request-item"
import { useTheme } from "@/components/theme-provider"
import { Badge } from "@/components/ui/badge"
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
import { ItemGroup } from "@/components/ui/item"
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover"
import { homeQuery, requestsQuery } from "@/lib/api"
import { formatDay } from "@/lib/format"
import type { Me } from "../../shared/employees"

function ThemeSwitcher() {
  const { theme, setTheme } = useTheme()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon" aria-label="Theme" />}
      >
        <SunIcon className="dark:hidden" />
        <MoonIcon className="hidden dark:block" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup value={theme} onValueChange={setTheme}>
          <DropdownMenuRadioItem value="light">Light</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark">Dark</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="system">System</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

const daysShown = 7

function isRecent(moment: string | null) {
  const age = Date.now() - Date.parse(moment ?? "")
  return age < daysShown * 24 * 60 * 60 * 1000
}

/**
 * What waits for this person, and recent answers to their own requests.
 * HR also hears about changed emergency contacts, and admins about exports
 * and people who showed many ID numbers.
 */
function Notifications() {
  const [open, setOpen] = useState(false)
  const { data: lists } = useQuery(requestsQuery)
  const { data: home } = useQuery(homeQuery)
  const exports = home?.exports ?? []
  const manyReveals = home?.manyReveals ?? []
  const contactChanges = home?.contactChanges ?? []
  const waiting = lists?.toDecide ?? []
  const answered = (lists?.mine ?? []).filter(({ decidedAt }) =>
    isRecent(decidedAt)
  )
  const count =
    waiting.length +
    answered.length +
    manyReveals.length +
    contactChanges.length +
    exports.length

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="relative"
            aria-label={
              waiting.length > 0
                ? `Notifications, ${waiting.length} waiting for you`
                : "Notifications"
            }
          />
        }
      >
        <BellIcon />
        {waiting.length > 0 && (
          <Badge className="absolute -top-0.5 -right-0.5 h-4 min-w-4 px-1 text-[0.625rem]">
            {waiting.length}
          </Badge>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80">
        <PopoverHeader>
          <PopoverTitle>Notifications</PopoverTitle>
          {count === 0 && <PopoverDescription>Nothing new.</PopoverDescription>}
        </PopoverHeader>
        {count > 0 && (
          <ItemGroup
            className="max-h-80 gap-2 overflow-y-auto"
            onClick={() => setOpen(false)}
          >
            {manyReveals.map(({ userId, name, count, at }) => (
              <PersonItem
                key={userId}
                name={name}
                to="/activity"
                description={`Saw ${count} ID numbers in an hour, ${formatDay(at)}`}
                badge={<Badge variant="destructive">Check</Badge>}
              />
            ))}
            {[...waiting, ...answered].map((request) => (
              <RequestItem key={request.id} request={request} />
            ))}
            {exports.map(({ id, name, exportedAt }) => (
              <PersonItem
                key={id}
                name={name}
                to="/activity"
                description={`Exported employees, ${formatDay(exportedAt)}`}
              />
            ))}
            {contactChanges.map(({ employee, changedAt }) => (
              <PersonItem
                key={employee.code}
                name={employee.fullName}
                to={`/employees/${employee.code}`}
                description={`Changed emergency contacts, ${formatDay(changedAt)}`}
              />
            ))}
          </ItemGroup>
        )}
      </PopoverContent>
    </Popover>
  )
}

function UserMenu({ me }: { me: Me }) {
  const name = me.employee?.fullName ?? me.email

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="rounded-full"
            aria-label="Your account"
          />
        }
      >
        <PersonAvatar name={name} className="size-7" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center gap-2">
            <PersonAvatar name={name} />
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
          <DropdownMenuItem render={<Link to="/sign-in" />}>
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
      <ThemeSwitcher />
      <Notifications />
      <UserMenu me={me} />
    </div>
  )
}
