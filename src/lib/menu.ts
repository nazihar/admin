import {
  CalendarClockIcon,
  CalendarDaysIcon,
  CalendarRangeIcon,
  ClockIcon,
  FileSignatureIcon,
  FolderKanbanIcon,
  HouseIcon,
  InboxIcon,
  LaptopIcon,
  ListTodoIcon,
  SendIcon,
  SettingsIcon,
  SquareCheckBigIcon,
  UsersIcon,
  WrenchIcon,
  type LucideIcon,
} from "lucide-react"

import type { Me } from "../../shared/employees"

export type MenuLink = { to: string; label: string; icon: LucideIcon }
export type MenuGroup = { label: string; links: MenuLink[] }

/**
 * The pages of the menu. "My" pages hold only the person's own things. The
 * groups under them are for looking after others, so most people have none. The
 * sidebar and the menu of a phone both show these.
 */
export function menuFor({
  roles,
  employee,
  isManager,
  handlesOffice,
}: Pick<
  Me,
  "roles" | "employee" | "isManager" | "handlesOffice"
>): MenuGroup[] {
  const isHr = roles.includes("hr")
  const isIt = roles.includes("it")
  const isAdmin = roles.includes("admin")
  const own = [
    { to: "/", label: "Home", icon: HouseIcon },
    ...(employee
      ? [
          { to: "/attendance", label: "My attendance", icon: ClockIcon },
          { to: "/leave", label: "My leave", icon: CalendarDaysIcon },
          { to: "/requests", label: "My requests", icon: SendIcon },
          { to: "/tasks", label: "My tasks", icon: SquareCheckBigIcon },
          { to: "/projects", label: "Projects", icon: FolderKanbanIcon },
          { to: "/memos", label: "Memos", icon: FileSignatureIcon },
        ]
      : []),
    { to: "/employees", label: "Employees", icon: UsersIcon },
  ]
  const approvals = { to: "/approvals", label: "Approvals", icon: InboxIcon }
  const teamTasks = isManager
    ? [{ to: "/tasks/team", label: "Team tasks", icon: ListTodoIcon }]
    : []
  const equipment = { to: "/equipment", label: "Equipment", icon: LaptopIcon }
  const office = {
    to: "/office-requests",
    label: "Office requests",
    icon: WrenchIcon,
  }
  const settings = { to: "/settings", label: "Settings", icon: SettingsIcon }
  const groups = [{ label: "", links: own }]

  if (isHr) {
    groups.push({
      label: "HR",
      links: [
        approvals,
        {
          to: "/attendance/team",
          label: "Attendance",
          icon: CalendarClockIcon,
        },
        { to: "/leave/team", label: "Leave", icon: CalendarRangeIcon },
        ...teamTasks,
        ...(handlesOffice && !isIt ? [office] : []),
        ...(isIt ? [] : [equipment]),
      ],
    })
  } else if (isManager) {
    groups.push({
      label: "My team",
      links: [
        approvals,
        {
          to: "/attendance/team",
          label: "Team attendance",
          icon: CalendarClockIcon,
        },
        { to: "/leave/team", label: "Team leave", icon: CalendarRangeIcon },
        ...teamTasks,
      ],
    })
  }
  if (isIt) groups.push({ label: "IT", links: [office, equipment] })
  if (isAdmin && !isHr) {
    // Requests of people in HR come to an admin, also to one without a team.
    groups.push({
      label: "Admin",
      links: [...(isManager ? [] : [approvals]), ...(isIt ? [] : [equipment])],
    })
  }
  // The last link of the last group.
  if (isHr || isIt || isAdmin) groups.at(-1)?.links.push(settings)
  return groups
}

/** These are parts of the settings with an address of their own. */
const inSettings = ["/users", "/activity", "/usage"]

/** Whether a page is this one, or stands below it. */
export const isWithin = (pathname: string, to: string) =>
  pathname === to || pathname.startsWith(`${to}/`)

/** The link that the open page belongs to, if it is in the menu. */
export function openLinkOf(
  groups: MenuGroup[],
  pathname: string
): string | undefined {
  const shown = inSettings.some((to) => isWithin(pathname, to))
    ? "/settings"
    : // Opened from the home page, and not in the menu.
      ["/home", "/away", "/notices"].some((to) => isWithin(pathname, to))
      ? "/"
      : pathname
  // A page that is not in the menu belongs to the link its address starts with.
  return groups
    .flatMap(({ links }) => links.map(({ to }) => to))
    .filter((to) => isWithin(shown, to))
    .sort((one, other) => other.length - one.length)
    .at(0)
}

/** Names that fit in the bar of a phone. */
const shortLabels: Record<string, string> = {
  "/tasks": "Tasks",
  "/requests": "Requests",
}

/**
 * What stands in the bar of a phone. Whoever answers requests has those there,
 * and their own ones in the menu.
 */
export function barLinksOf(groups: MenuGroup[]): MenuLink[] {
  const links = groups.flatMap(({ links }) => links)
  const answers = links.some(({ to }) => to === "/approvals")
  return ["/", "/tasks", answers ? "/approvals" : "/requests"].flatMap(
    (place) =>
      links
        .filter(({ to }) => to === place)
        .map((link) => ({ ...link, label: shortLabels[place] ?? link.label }))
  )
}
