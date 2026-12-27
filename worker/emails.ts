import {
  and,
  eq,
  gte,
  inArray,
  isNull,
  ne,
  notExists,
  notLike,
  or,
  sql,
  type SQL,
} from "drizzle-orm"

import { emails, employees, requests, users } from "../db/schema"
import { appName } from "../shared/brand"
import {
  limitConsequences,
  limitLabels,
  percent,
  shareUsed,
  usageLevels,
} from "../shared/limits"
import type { RequestSummary } from "../shared/requests"
import type { Actor } from "./actor"
import { approversOf, isHrAway } from "./approvers"
import { currentJobs, currentStatuses } from "./current"
import type { Database } from "./database"
import { hasRole, isInHr, isStandIn } from "./has-role"
import { officeReminder } from "./office-emails"
import { isOverdue, readUsage } from "./usage"
import { userName } from "./user-name"

// Emails are saved together with what they are about, so none is lost or sent
// for something that failed. worker/email-sender.ts sends them. They never
// hold more than a name and the kind of request, because an email can be read
// on a locked phone or forwarded. The details are behind the link.

export type Email = Pick<
  typeof emails.$inferInsert,
  "kind" | "subject" | "text" | "button" | "path" | "requestIds"
>
type RequestKind = typeof requests.$inferSelect.kind

/** For everyone who matches, can sign in, and still works here. */
export async function saveFor(
  db: Database,
  today: string,
  who: SQL | undefined,
  email: Email,
  /** How many people can get it. */
  most?: number
): Promise<number> {
  const statuses = currentStatuses(db, today)
  const query = db
    .select({ userId: users.id })
    .from(users)
    .leftJoin(statuses, eq(statuses.employeeId, users.employeeId))
    .where(
      and(
        who,
        isNull(users.disabledAt),
        or(isNull(statuses.status), ne(statuses.status, "left")),
        // Nobody reads the addresses of the made-up people.
        notLike(users.email, "%@example.com")
      )
    )
    .$dynamic()
  const people = await (most === undefined ? query : query.limit(most))
  if (people.length > 0) {
    await db
      .insert(emails)
      .values(people.map(({ userId }) => ({ userId, ...email })))
  }
  return people.length
}

export async function emailInvitations(
  db: Database,
  today: string,
  employeeIds: string[]
): Promise<void> {
  await saveFor(db, today, inArray(users.employeeId, employeeIds), {
    kind: "invitation",
    subject: `You can now sign in to ${appName}`,
    text: `${appName} gave you a login for its HR tool, where you can see your record and ask for leave. Start by choosing a password. You will get a code by email to confirm your address.`,
    button: "Choose a password",
    path: "/set-password",
  })
}

/** The login moved to this address, which needs a password of its own. */
export async function emailNewAddress(
  db: Database,
  today: string,
  userId: string
): Promise<void> {
  await saveFor(db, today, eq(users.id, userId), {
    kind: "invitation",
    subject: `Your sign-in address for ${appName} changed`,
    text: `From now on you sign in to ${appName} with this email address. Choose a password to continue. You will get a code by email to confirm the address.`,
    button: "Choose a password",
    path: "/set-password",
  })
}

const sentWords: Record<RequestKind, string> = {
  profile_change: "suggested a change to their record",
  leave: "asked for leave",
  attendance_correction: "asked to correct their attendance",
}

async function requestEmail(
  db: Database,
  requestId: string,
  extra = ""
): Promise<{ kind: RequestKind; employeeId: string; email: Email }> {
  const [request] = await db
    .select({
      kind: requests.kind,
      employeeId: requests.employeeId,
      name: employees.fullName,
    })
    .from(requests)
    .innerJoin(employees, eq(employees.id, requests.employeeId))
    .where(eq(requests.id, requestId))
  const { kind, employeeId, name } = request
  return {
    kind,
    employeeId,
    email: {
      kind: "request_sent",
      subject: `${name} is waiting for your answer`,
      text: `${name} ${sentWords[kind]}${extra}. Open the request to see the details and answer it.`,
      button: "Open the request",
      path: `/approvals/${requestId}`,
    },
  }
}

/** The path in requestEmail, to find the emails about a request. */
export const pathToAnswer = (requestId: typeof requests.id) =>
  sql<string>`'/approvals/' || ${requestId}`

const tooLong = "has waited for your answer for more than two working days"

/** A memo that waits for someone's signature. */
export type WaitingMemo = {
  kind: "memo"
  /** Of the version, because each asks everyone again. */
  id: string
  memoId: string
  initiator: string
}

/** Like the first email, it doesn't say what the memo is about. */
const memoReminder = ({ memoId, initiator }: WaitingMemo) => ({
  subject: `A memo from ${initiator} is waiting for your signature`,
  text: `A memo from ${initiator} ${tooLong}.`,
  button: "Open the memo",
  path: `/memos/${memoId}`,
})

/** One email for everything that waited too long for this person. */
export async function emailReminder(
  db: Database,
  today: string,
  userId: string,
  waiting: ((RequestSummary | WaitingMemo) & { list: string })[]
): Promise<void> {
  const [first] = waiting
  // Someone who answers for a team and for IT sees both on the home page.
  const isOneList = waiting.every(({ list }) => list === first.list)
  const hasMemo = waiting.some(({ kind }) => kind === "memo")
  const what = !hasMemo
    ? "requests"
    : waiting.every(({ kind }) => kind === "memo")
      ? "memos"
      : "requests and memos"
  const many = {
    subject: `${waiting.length} ${what} are waiting for your answer`,
    text: `${waiting.length} ${what} have waited for your answer for more than two working days. Open the list to see and answer them.`,
    button: isOneList ? "Open the list" : "Open the home page",
    path: isOneList ? first.list : "/",
  }
  const email =
    waiting.length > 1
      ? many
      : first.kind === "memo"
        ? memoReminder(first)
        : first.kind === "office"
          ? officeReminder(first)
          : (await requestEmail(db, first.id, ` and ${tooLong}`)).email
  await saveFor(db, today, eq(users.id, userId), {
    ...email,
    kind: "reminder",
    subject: `Reminder: ${email.subject}`,
    // For a memo, the ID of its version.
    requestIds: waiting.map(({ id }) => id),
  })
}

/** Tells whoever answers it: the same people as in worker/approvers.ts. */
export async function emailNewRequest(
  db: Database,
  today: string,
  requestId: string
): Promise<void> {
  const { kind, employeeId, email } = await requestEmail(db, requestId)

  if (kind !== "profile_change") {
    const approvers = approversOf(db, today)
    const [approver] = await db
      .select({
        managerId: approvers.managerId,
        canManagerAnswer: approvers.canManagerAnswer,
      })
      .from(approvers)
      .where(eq(approvers.employeeId, employeeId))
    if (approver?.managerId && approver.canManagerAnswer) {
      await saveFor(db, today, eq(users.employeeId, approver.managerId), email)
      return
    }
  }
  const hasStandIn = kind !== "profile_change"
  await saveForHr(db, today, employeeId, email, undefined, hasStandIn)
}

/** Leave and attendance need HR's answer too, from another person. */
export async function emailHrAfterManager(
  db: Database,
  today: string,
  manager: Actor,
  requestId: string
): Promise<void> {
  const { employeeId, email } = await requestEmail(
    db,
    requestId,
    ", and their manager approved it"
  )
  await saveForHr(db, today, employeeId, email, ne(users.id, manager.userId))
}

/** Tells HR once when the manager didn't answer in time. */
export async function emailHrInstead(
  db: Database,
  today: string,
  requestId: string,
  managerId: string | null
): Promise<void> {
  const { employeeId, email } = await requestEmail(
    db,
    requestId,
    ", and their manager hasn't answered"
  )
  const isNotManager = managerId
    ? or(isNull(users.employeeId), ne(users.employeeId, managerId))
    : undefined
  const [earlier] = await db
    .select({ id: emails.id })
    .from(emails)
    .innerJoin(users, eq(users.id, emails.userId))
    .where(
      and(
        eq(emails.path, email.path),
        eq(emails.kind, "request_sent"),
        isNotManager,
        // An earlier manager, or an admin who stood in, may have had one too.
        (await isInHr(db, employeeId))
          ? or(hasRole(db, "hr"), hasRole(db, "admin"))
          : hasRole(db, "hr")
      )
    )
    .limit(1)
  if (!earlier) await saveForHr(db, today, employeeId, email, isNotManager)
}

/**
 * Tells admins about a request that waits while HR is away, unless they got an
 * email about it before.
 */
export async function emailStandIns(
  db: Database,
  today: string,
  requestId: string
): Promise<void> {
  const { employeeId, email } = await requestEmail(
    db,
    requestId,
    ", and HR is away"
  )
  await saveFor(
    db,
    today,
    and(
      isStandIn(db),
      or(isNull(users.employeeId), ne(users.employeeId, employeeId)),
      notExists(
        db
          .select({ id: emails.id })
          .from(emails)
          .where(
            and(
              eq(emails.userId, users.id),
              eq(emails.path, email.path),
              eq(emails.kind, "request_sent")
            )
          )
      )
    ),
    email
  )
}

async function saveForHr(
  db: Database,
  today: string,
  employeeId: string,
  email: Email,
  who?: SQL,
  /** An admin answers these while HR is away. */
  hasStandIn = true
): Promise<void> {
  const isSomeoneElse = and(
    or(isNull(users.employeeId), ne(users.employeeId, employeeId)),
    who
  )
  const isForAdmins = await isInHr(db, employeeId)
  if (hasStandIn && !isForAdmins && (await isHrAway(db, today))) {
    const admins = and(isSomeoneElse, isStandIn(db))
    if ((await saveFor(db, today, admins, email)) > 0) return
  }
  const saved = await saveFor(
    db,
    today,
    and(isSomeoneElse, hasRole(db, "hr")),
    email
  )
  if (saved > 0) return

  if (isForAdmins) {
    await saveFor(db, today, and(isSomeoneElse, hasRole(db, "admin")), email)
  }
}

const requestWords: Record<RequestKind, string> = {
  profile_change: "suggested change",
  leave: "leave request",
  attendance_correction: "attendance request",
}

export async function nameOfActor(
  db: Database,
  { userId }: Actor
): Promise<string> {
  const [{ name }] = await db
    .select(userName(employees))
    .from(users)
    .leftJoin(employees, eq(employees.id, users.employeeId))
    .where(eq(users.id, userId))
  return name
}

/** Tells the person who asked. The reason is only on the request itself. */
export async function emailAnswer(
  db: Database,
  today: string,
  actor: Actor,
  requestId: string
): Promise<void> {
  const [request] = await db
    .select({
      kind: requests.kind,
      employeeId: requests.employeeId,
      status: requests.status,
    })
    .from(requests)
    .where(eq(requests.id, requestId))
  const answeredBy = await nameOfActor(db, actor)
  const answer = request.status === "approved" ? "approved" : "refused"
  const words = requestWords[request.kind]

  await saveFor(db, today, eq(users.employeeId, request.employeeId), {
    kind: "request_answered",
    subject: `Your ${words} was ${answer}`,
    text: `${answeredBy} ${answer} your ${words}.`,
    button: "Open the request",
    path: `/requests/${requestId}`,
  })
}

/** A holiday was added or removed on days of approved leave. */
export async function emailLeaveDaysChanged(
  db: Database,
  today: string,
  employeeId: string,
  requestId: string
): Promise<void> {
  await saveFor(db, today, eq(users.employeeId, employeeId), {
    kind: "request_answered",
    subject: "A holiday changed your leave",
    text: "The office holidays changed after your leave was approved, so it now uses a different number of days. Your balance is already corrected.",
    button: "Open your leave",
    path: `/requests/${requestId}`,
  })
}

/**
 * Tells the person and their manager what HR wrote down, or an admin for someone
 * in HR. Nobody has to answer.
 */
export async function emailEntered(
  db: Database,
  today: string,
  actor: Actor,
  requestId: string
): Promise<void> {
  await tellBoth(db, today, actor, requestId, (kind) => {
    const words = kind === "leave" ? "Leave" : "A change to attendance"
    return {
      subject: `${words} was entered`,
      ownText: "If it isn't right, please tell HR.",
    }
  })
}

/** Tells the person and their manager, except for whoever cancelled it. */
export async function emailCancelledLeave(
  db: Database,
  today: string,
  actor: Actor,
  requestId: string
): Promise<void> {
  await tellBoth(db, today, actor, requestId, () => ({
    subject: "Approved leave was cancelled",
    ownText: "The days are back in your balance.",
  }))
}

/** Someone came back early. */
export async function emailShortenedLeave(
  db: Database,
  today: string,
  actor: Actor,
  requestId: string
): Promise<void> {
  await tellBoth(db, today, actor, requestId, () => ({
    subject: "Approved leave was shortened",
    ownText:
      "The days that are left over are back in your balance. If it isn't right, please tell HR.",
  }))
}

/** Something that is done already. The manager doesn't have to do anything. */
async function tellBoth(
  db: Database,
  today: string,
  actor: Actor,
  requestId: string,
  describe: (kind: RequestKind) => { subject: string; ownText: string }
): Promise<void> {
  const jobs = currentJobs(db, today)
  const [{ kind, employeeId, name, managerId }] = await db
    .select({
      kind: requests.kind,
      employeeId: requests.employeeId,
      name: employees.fullName,
      managerId: jobs.managerId,
    })
    .from(requests)
    .innerJoin(employees, eq(employees.id, requests.employeeId))
    .leftJoin(jobs, eq(jobs.employeeId, requests.employeeId))
    .where(eq(requests.id, requestId))
  const { subject, ownText } = describe(kind)
  const tell = (toEmployee: string, forWhom: string, text: string) =>
    saveFor(
      db,
      today,
      and(eq(users.employeeId, toEmployee), ne(users.id, actor.userId)),
      {
        kind: "request_answered",
        subject: `${subject} for ${forWhom}`,
        text: `${subject} for ${forWhom}. ${text}`,
        button: "See the details",
        path: `/requests/${requestId}`,
      }
    )

  await tell(employeeId, "you", ownText)
  if (managerId) await tell(managerId, name, "You don't have to do anything.")
}

/** Neon sends the code through the same email service, with the same limit. */
export async function countCodeEmail(
  db: Database,
  userId: string
): Promise<void> {
  await db.insert(emails).values({
    userId,
    kind: "sign_in_code",
    subject: "",
    text: "",
    button: "",
    path: "",
    sentAt: new Date(),
  })
}

const daysBetweenWarnings = 7

/** Tells admins what the home page also shows, at most once a week for each. */
export async function emailWarnings(
  db: Database,
  today: string
): Promise<void> {
  const { limits, lastBackup } = await readUsage(db)
  const warnings = limits.flatMap(({ name, used }) => {
    const share = shareUsed(name, used ?? 0)
    if (share < usageLevels.warn) return []
    const level =
      share >= usageLevels.urgent ? usageLevels.urgent : usageLevels.warn
    return {
      // The level and not the exact share, so that each is sent once.
      subject: `${limitLabels[name]}: over ${percent(level)} of the free limit`,
      text: `${limitLabels[name]} is at ${percent(share)} of what is free. ${limitConsequences[name]}`,
    }
  })
  if (lastBackup && isOverdue(lastBackup)) {
    warnings.push({
      subject: "A nightly backup is missing",
      text: `The last good backup is ${lastBackup.name}. The Backup page on GitHub shows what went wrong.`,
    })
  }

  const lately = new Date(Date.now() - daysBetweenWarnings * 24 * 3600 * 1000)
  for (const warning of warnings) {
    const earlier = await db.$count(
      emails,
      and(eq(emails.subject, warning.subject), gte(emails.createdAt, lately))
    )
    if (earlier > 0) continue
    await saveFor(db, today, hasRole(db, "admin"), {
      kind: "warning",
      ...warning,
      button: "See limits and backups",
      path: "/usage",
    })
  }
}
