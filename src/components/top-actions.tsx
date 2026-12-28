import { Fragment, useState } from "react"
import { useQuery } from "@tanstack/react-query"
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

import { EmptyState } from "@/components/empty-state"
import { NoticeItem } from "@/components/notice-item"
import { OfficeRequestItem } from "@/components/office-request-item"
import { PersonAvatar } from "@/components/person"
import { PersonItem } from "@/components/person-item"
import { OwnRequestItem, RequestItem } from "@/components/request-item"
import { StatusBadge } from "@/components/status-badge"
import { WaitingMemoItem } from "@/components/waiting-memo-item"
import { WaitingTaskItem } from "@/components/waiting-task-item"
import { WarrantyItem } from "@/components/warranty-item"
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
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover"
import { useNewRequest } from "@/hooks/use-new-request"
import { usePageDrawer } from "@/hooks/use-page-drawer"
import { homeQuery, requestsQuery, useSignOut } from "@/lib/api"
import { formatDay } from "@/lib/format"
import { documentKindLabels, ownPartLabels } from "@/lib/labels"
import { waitingMemosQuery } from "@/lib/memo-api"
import { waitingTasksQuery } from "@/lib/task-api"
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

const daysShown = 7

function isRecent(moment: string | null) {
  const age = Date.now() - Date.parse(moment ?? "")
  return age < daysShown * 24 * 60 * 60 * 1000
}

/**
 * New notices, what waits for this person, memos, tasks that are due, and
 * recent answers to their own requests. IT also hears about office requests
 * and warranties that end soon, HR about contacts and photos that people
 * changed, and admins about exports and people who showed many ID numbers.
 */
function Notifications() {
  const [open, setOpen] = useState(false)
  const { data: lists } = useQuery(requestsQuery)
  const { data: home } = useQuery(homeQuery)
  const { data: tasks = [] } = useQuery(waitingTasksQuery)
  const { data: memos = [] } = useQuery(waitingMemosQuery)
  const notices = (home?.notices ?? []).filter(({ isNew }) => isNew)
  const exports = home?.exports ?? []
  const manyReveals = home?.manyReveals ?? []
  const ownChanges = home?.ownChanges ?? []
  const documents = home?.waitingDocuments ?? []
  const warranties = home?.endingWarranties ?? []
  const waiting = lists?.toDecide ?? []
  const officeWork = home?.officeWork ?? []
  const officeNews = (lists?.mine ?? []).filter(
    (request) => request.kind === "office" && request.hasNews
  )
  const answered = (lists?.mine ?? []).filter(
    ({ kind, decidedAt }) => kind !== "office" && isRecent(decidedAt)
  )
  const changedLeave = (lists?.mine ?? []).filter(
    (request) =>
      request.kind === "leave" &&
      request.status === "approved" &&
      isRecent(request.daysChangedAt)
  )
  const needed =
    notices.length +
    waiting.length +
    documents.length +
    officeWork.length +
    officeNews.length +
    memos.length +
    tasks.length
  const count =
    needed +
    answered.length +
    changedLeave.length +
    manyReveals.length +
    ownChanges.length +
    warranties.length +
    exports.length

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            size="icon"
            className="relative"
            aria-label={
              needed > 0
                ? `Notifications, ${needed} waiting for you`
                : "Notifications"
            }
          />
        }
      >
        <BellIcon />
        {needed > 0 && (
          <Badge className="absolute -top-0.5 -right-0.5 h-4 min-w-4 px-1 text-[0.625rem]">
            {needed}
          </Badge>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80">
        <PopoverHeader>
          <PopoverTitle>Notifications</PopoverTitle>
        </PopoverHeader>
        {count === 0 && <EmptyState title="Nothing new" />}
        {count > 0 && (
          <ItemGroup
            className="max-h-80 gap-2 overflow-y-auto"
            onClick={() => setOpen(false)}
          >
            {notices.map((notice) => (
              <NoticeItem key={notice.id} notice={notice} />
            ))}
            {manyReveals.map(({ person, count, at }) => (
              <PersonItem
                key={person.code ?? person.name}
                {...person}
                to="/activity"
                description={`Saw ${count} ID numbers in an hour, ${formatDay(at)}`}
                badge={<StatusBadge status="check" />}
              />
            ))}
            {waiting.map((request) => (
              <RequestItem key={request.id} request={request} />
            ))}
            {documents.map(({ id, kind, employee }) => (
              <PersonItem
                key={id}
                name={employee.fullName}
                code={employee.code}
                to={`/employees/${employee.code}/documents/${id}`}
                description={`Sent a file: ${documentKindLabels[kind]}`}
                badge={<StatusBadge status="waitingHr" />}
              />
            ))}
            {memos.map((memo) => (
              <WaitingMemoItem key={memo.id} memo={memo} />
            ))}
            {officeWork.map((request) => (
              <OfficeRequestItem key={`work-${request.id}`} request={request} />
            ))}
            {officeNews.map((request) => (
              <OwnRequestItem key={request.id} request={request} />
            ))}
            {answered.map((request) => (
              <OwnRequestItem key={request.id} request={request} />
            ))}
            {changedLeave.map(({ id, employee }) => (
              <PersonItem
                key={`changed-${id}`}
                name={employee.fullName}
                code={employee.code}
                to={`/requests/${id}`}
                description="A holiday changed the days of your leave"
              />
            ))}
            {tasks.map((task) => (
              <WaitingTaskItem key={task.id} task={task} />
            ))}
            {warranties.map((warranty) => (
              <WarrantyItem key={warranty.id} warranty={warranty} />
            ))}
            {exports.map(({ id, person, exportedAt }) => (
              <PersonItem
                key={id}
                {...person}
                to="/activity"
                description={`Exported employees, ${formatDay(exportedAt)}`}
              />
            ))}
            {ownChanges.map(({ employee, parts, changedAt }) => (
              <PersonItem
                key={employee.code}
                name={employee.fullName}
                code={employee.code}
                to={`/employees/${employee.code}`}
                description={`Changed their ${parts.map((part) => ownPartLabels[part]).join(", ")}, ${formatDay(changedAt)}`}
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
  const navigate = useNavigate()
  const { mutate: signOut } = useSignOut()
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
      <Notifications />
      <UserMenu me={me} />
    </div>
  )
}
