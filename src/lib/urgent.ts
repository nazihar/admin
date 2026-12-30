import { formatAgo, formatDate, formatDay, formatDays } from "@/lib/format"
import { needsMe, pathToOpen } from "@/lib/memo-words"
import { approvalPathOf, detailsOf, titleOf } from "@/lib/request-words"
import { formatClock } from "@/lib/shifts"
import type { Tone } from "@/lib/status"
import type { PersonLink } from "../../shared/employees"
import type { Home, HomeAttendance, UpcomingDate } from "../../shared/home"
import { daysBetween } from "../../shared/leave-days"
import { limitLabels, shareWords, usageLevels } from "../../shared/limits"
import type { MemoSummary } from "../../shared/memos"
import type { OfficeSummary } from "../../shared/office-requests"
import type { RequestSummary } from "../../shared/requests"
import type { TaskSummary } from "../../shared/tasks"
import { officeToday } from "../../shared/today"

export type UrgentRow = {
  id: string
  kind:
    | "request"
    | "task"
    | "memo"
    | "office"
    | "record"
    | "punch"
    | "device"
    | "backup"
    | "limit"
  title: string
  about: string
  /** Why it can't wait. */
  why: string
  /** Red comes before amber. */
  tone: Extract<Tone, "red" | "amber">
  /** Among those of the same color, the lowest comes first. */
  order: number
  to: string
  /** Their photo takes the place of an icon. */
  person?: PersonLink
  /** Something to approve or refuse. */
  request?: RequestSummary
  /** A step that has a page of its own. */
  action?: { to: string; label: string }
}

type Waiting = {
  /** Empty for an admin who is not an employee. */
  ownCode?: string
  isHr: boolean
  home: Home
  /** Empty if it couldn't be asked for. */
  attendance?: HomeAttendance
  /** What this person has to approve or refuse. */
  requests: RequestSummary[]
  tasks: TaskSummary[]
  memos: MemoSummary[]
}

/** Memos and office requests have no last day, so they count from here. */
const longWait = 2

const daysSince = (moment: string, today: string) =>
  daysBetween(officeToday(new Date(moment)), today)

/** What can't wait, out of all that waits for this person. */
export function findUrgent(waiting: Waiting, today: string): UrgentRow[] {
  const { home, requests, tasks, memos } = waiting
  return [
    ...urgentChecks(home),
    ...(waiting.attendance ? urgentPunches(waiting.attendance, today) : []),
    ...requests.flatMap((request) => urgentRequest(request, today)),
    ...tasks.flatMap((task) => urgentTask(task, today)),
    ...memos.flatMap((memo) => urgentMemo(memo, today)),
    ...(home.officeWork ?? []).flatMap((request) =>
      urgentOffice(request, today).map((row) => ({
        ...row,
        to: `/office-requests/${request.id}`,
      }))
    ),
    ...(waiting.isHr
      ? home.upcoming
          // Someone else decides about the only person in HR.
          .filter(({ employee }) => employee.code !== waiting.ownCode)
          .flatMap((entry) => urgentDate(entry, today))
      : []),
  ].sort(
    (one, other) =>
      Number(one.tone === "amber") - Number(other.tone === "amber") ||
      one.order - other.order
  )
}

/** For admins: what could stop the tool, or lose data. */
function urgentChecks({ missedBackup, nearLimits = [] }: Home): UrgentRow[] {
  return [
    ...(missedBackup
      ? [
          {
            id: "backup",
            kind: "backup" as const,
            title: "The nightly backup is missing",
            about: missedBackup.lastAt
              ? `The last one is from ${formatDay(missedBackup.lastAt)}`
              : "There isn't one yet",
            why: "Missing",
            tone: "red" as const,
            order: -1000,
            to: "/usage",
          },
        ]
      : []),
    ...nearLimits.map(({ name, share }) => ({
      id: name,
      kind: "limit" as const,
      title:
        name === "cloudflare_stopped"
          ? "Some requests didn't work"
          : "A free plan is getting full",
      about: limitLabels[name],
      why: shareWords(name, share),
      tone: share >= usageLevels.urgent ? ("red" as const) : ("amber" as const),
      order: -100 * share,
      to: "/usage",
    })),
  ]
}

/** Today's own punch isn't here, because it has a button at the top. */
function urgentPunches(
  { missing, silentSince }: HomeAttendance,
  today: string
): UrgentRow[] {
  return [
    ...(silentSince
      ? [
          {
            id: "device",
            kind: "device" as const,
            title: "The attendance device is silent",
            about: `Last connected: ${formatAgo(silentSince)}`,
            why: "Not connected",
            tone: "red" as const,
            order: -500,
            to: "/settings/attendance/device",
          },
        ]
      : []),
    ...(missing
      ? [
          {
            id: "punch",
            kind: "punch" as const,
            title: missing.at ? "Punch missing" : "No punches",
            about: missing.at
              ? `Only one punch, at ${formatClock(missing.at)}`
              : "Counts as absent until you ask for a change or leave",
            why:
              daysBetween(missing.date, today) === 1
                ? "Yesterday"
                : formatDate(missing.date),
            tone: "amber" as const,
            order: 0,
            to: "/attendance",
            action: {
              to: `/attendance/change?date=${missing.date}`,
              label: "Ask for a change",
            },
          },
        ]
      : []),
  ]
}

function urgentRequest(request: RequestSummary, today: string): UrgentRow[] {
  if (request.kind === "office") return urgentOffice(request, today)
  // A change of a record has no last day to answer.
  if (request.kind === "profile_change") return []

  const row = {
    id: request.id,
    kind: "request" as const,
    title: request.employee.fullName,
    about: `${titleOf(request)}, ${detailsOf(request)}`,
    to: approvalPathOf(request),
    person: request.employee,
    request,
  }
  if (request.kind === "leave" && request.endsOn >= today) {
    const until = daysBetween(today, request.startsOn)
    if (until <= 1) {
      return [
        {
          ...row,
          why:
            until < 0
              ? "Already started"
              : until === 0
                ? "Starts today"
                : "Starts tomorrow",
          tone: "red",
          order: until,
        },
      ]
    }
  }
  if (request.dueOn > today) return []
  const waited = daysSince(request.sentAt, today)
  return [
    {
      ...row,
      why: waited > 0 ? `Waiting ${formatDays(waited)}` : "Answer today",
      tone: "amber",
      order: -waited,
    },
  ]
}

function urgentTask(task: TaskSummary, today: string): UrgentRow[] {
  const { id, title, dueOn, status, isMine, isGiver, giver } = task
  const isToDo = status === "todo" || status === "in_progress"
  if (!isMine || !isToDo || !dueOn || dueOn > today) return []

  const late = daysBetween(dueOn, today)
  return [
    {
      id,
      kind: "task",
      title,
      about: isGiver ? "Your own task" : `Task from ${giver.name}`,
      why: late > 0 ? `${formatDays(late)} late` : "Due today",
      tone: late > 0 ? "red" : "amber",
      order: -late,
      to: `/tasks/${id}`,
    },
  ]
}

function urgentMemo(memo: MemoSummary, today: string): UrgentRow[] {
  const waited = daysSince(memo.at, today)
  if (!needsMe(memo) || waited < longWait) return []

  return [
    {
      id: memo.id,
      kind: "memo",
      title: memo.subject,
      about: memo.isMyTurn
        ? `Memo from ${memo.initiator.fullName}, needs your ${memo.kind === "sign" ? "signature" : "approval"}`
        : memo.needsOther
          ? `Your memo needs someone else to ${memo.kind === "sign" ? "sign" : "approve"} it`
          : memo.status === "paper"
            ? "Your memo waits for the signed paper"
            : "Your memo was returned to you",
      why: `Waiting ${formatDays(waited)}`,
      tone: "amber",
      order: -waited,
      to: pathToOpen(memo),
    },
  ]
}

function urgentOffice(request: OfficeSummary, today: string): UrgentRow[] {
  // After the manager's approval, IT has it since then.
  const waited = daysSince(request.decidedAt ?? request.sentAt, today)
  if (waited < longWait) return []

  return [
    {
      id: request.id,
      kind: "office",
      title: request.subject,
      about: `${titleOf(request)}, from ${request.employee.fullName}`,
      why: `Waiting ${formatDays(waited)}`,
      tone: "amber",
      order: -waited,
      to: approvalPathOf(request),
      request: request.status === "pending" ? request : undefined,
    },
  ]
}

/** Probation or a contract that ended, while HR decided nothing. */
function urgentDate(entry: UpcomingDate, today: string): UrgentRow[] {
  const { kind, date, employee } = entry
  if (kind !== "probation_ends" && kind !== "contract_ends") return []
  if (date >= today) return []

  const late = daysBetween(date, today)
  return [
    {
      id: `${kind} ${employee.code}`,
      kind: "record",
      title: employee.fullName,
      about: `${kind === "contract_ends" ? "Contract" : "Probation"} ended ${formatDate(date)}, not decided yet`,
      why: `Ended ${formatDays(late)} ago`,
      tone: "red",
      order: -late,
      to: `/employees/${employee.code}`,
      person: employee,
    },
  ]
}
