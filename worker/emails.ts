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

import {
  attendanceCorrections,
  emails,
  employees,
  leaveRequests,
  leaveTypes,
  requests,
  users,
} from "../db/schema"
import { appName } from "../shared/brand"
import { formatLeave } from "../shared/format-date"
import {
  limitConsequences,
  limitLabels,
  percent,
  shareUsed,
  usageLevels,
} from "../shared/limits"
import type { NewsKind } from "../shared/notifications"
import type { RequestSummary } from "../shared/requests"
import type { SuggestSection } from "../shared/suggestions"
import { correctionLabels, suggestSectionLabels } from "../shared/words"
import type { Actor } from "./actor"
import { approversOf, isHrAway } from "./approvers"
import { currentJobs } from "./current"
import type { Database } from "./database"
import { hasRole, isInHr, isStandIn } from "./has-role"
import {
  findUsers,
  settle,
  tell,
  wasNotAsked,
  wasNotTold,
  type NewsToTell,
} from "./news"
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
  // Nobody reads the addresses of the made-up people.
  const isReal = notLike(users.email, "%@example.com")
  const query = findUsers(db, today, and(who, isReal)).$dynamic()
  const people = await (most === undefined ? query : query.limit(most))
  if (people.length > 0) {
    await db
      .insert(emails)
      .values(people.map(({ id: userId }) => ({ userId, ...email })))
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

/** Such as in "approved your leave". */
const newsWords = {
  leave: { sent: "asked for leave", thing: "leave" },
  times: {
    sent: "asked to correct their attendance",
    thing: "attendance correction",
  },
  home: { sent: "asked to work from home", thing: "work from home" },
  visit: { sent: "asked for field work", thing: "field work" },
  profile_change: {
    sent: "suggested a change to their record",
    thing: "suggested change",
  },
}

/** What the bell says about a request, for those who may open it. */
async function describe(db: Database, requestId: string) {
  const [{ correction, leave, typeName, ...request }] = await db
    .select({
      kind: requests.kind,
      status: requests.status,
      section: requests.section,
      employeeId: requests.employeeId,
      name: employees.fullName,
      userId: users.id,
      managerApprovedBy: requests.managerApprovedBy,
      leave: leaveRequests,
      typeName: leaveTypes.name,
      correction: attendanceCorrections,
    })
    .from(requests)
    .innerJoin(employees, eq(employees.id, requests.employeeId))
    .leftJoin(users, eq(users.employeeId, requests.employeeId))
    .leftJoin(leaveRequests, eq(leaveRequests.requestId, requests.id))
    .leftJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.typeId))
    .leftJoin(
      attendanceCorrections,
      eq(attendanceCorrections.requestId, requests.id)
    )
    .where(eq(requests.id, requestId))
  const { kind, section } = request
  if (kind === "leave") {
    const detail = `${typeName}, ${formatLeave(leave!)}`
    return { ...request, ...newsWords.leave, detail }
  }
  if (kind === "attendance_correction") {
    const { kind: how, date: startsOn, endsOn } = correction!
    const days = formatLeave({ startsOn, endsOn, halfDay: null })
    const detail = `${correctionLabels[how]}, ${days}`
    return { ...request, ...newsWords[how], detail }
  }
  const detail = suggestSectionLabels[section as SuggestSection]
  return { ...request, ...newsWords.profile_change, detail }
}

type AskingKind = "request_sent" | "request_second" | "request_unanswered"

/** For whoever has to answer: what the bell says, and the email. */
async function askToAnswer(
  db: Database,
  requestId: string,
  newsKind: AskingKind = "request_sent",
  extra = ""
): Promise<{
  kind: RequestKind
  employeeId: string
  email: Email
  news: NewsToTell
}> {
  const about = await describe(db, requestId)
  const { kind, employeeId, name } = about
  const path = `/approvals/${requestId}`
  return {
    kind,
    employeeId,
    email: {
      kind: "request_sent",
      subject: `${name} is waiting for your answer`,
      text: `${name} ${sentWords[kind]}${extra}. Open the request to see the details and answer it.`,
      button: "Open the request",
      path,
    },
    news: {
      kind: kind === "profile_change" ? "change_suggested" : newsKind,
      by: about.userId,
      text: about.sent + extra,
      detail: about.detail,
      path,
      status: "pending",
    },
  }
}

/** The path in askToAnswer, to find the emails about a request. */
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
          : (await askToAnswer(db, first.id, "request_sent", ` and ${tooLong}`))
              .email
  await saveFor(db, today, eq(users.id, userId), {
    ...email,
    kind: "reminder",
    subject: `Reminder: ${email.subject}`,
    // For a memo, the ID of its version.
    requestIds: waiting.map(({ id }) => id),
  })
}

/** Tells whoever answers it: the same people as in worker/approvers.ts. */
export async function tellNewRequest(
  db: Database,
  today: string,
  requestId: string
): Promise<void> {
  const { kind, employeeId, email, news } = await askToAnswer(db, requestId)
  const isForTeam = kind !== "profile_change"

  let who: SQL | undefined
  if (isForTeam) {
    const approvers = approversOf(db, today)
    const [approver] = await db
      .select({
        managerId: approvers.managerId,
        canManagerAnswer: approvers.canManagerAnswer,
      })
      .from(approvers)
      .where(eq(approvers.employeeId, employeeId))
    if (approver?.managerId && approver.canManagerAnswer) {
      who = eq(users.employeeId, approver.managerId)
    }
  }
  who ??= await hrFor(db, today, employeeId, undefined, isForTeam)
  await tell(db, today, who, news)
  await saveFor(db, today, who, email)
}

/** Leave and attendance need HR's answer too, from another person. */
export async function tellHrAfterManager(
  db: Database,
  today: string,
  manager: Actor,
  requestId: string
): Promise<void> {
  const { employeeId, email, news } = await askToAnswer(
    db,
    requestId,
    "request_second",
    ", and their manager approved it"
  )
  // Nobody else has to give the manager's answer anymore.
  await settle(db, news.path)
  const isSomeoneElse = ne(users.id, manager.userId)
  const who = await hrFor(db, today, employeeId, isSomeoneElse)
  await tell(db, today, who, news)
  await saveFor(db, today, who, email)
}

/** Tells HR once when the manager didn't answer in time. */
export async function tellHrInstead(
  db: Database,
  today: string,
  requestId: string,
  managerId: string | null
): Promise<void> {
  const { employeeId, email, news } = await askToAnswer(
    db,
    requestId,
    "request_unanswered",
    ", and their manager hasn't answered"
  )
  const isNotManager = managerId
    ? or(isNull(users.employeeId), ne(users.employeeId, managerId))
    : undefined
  const who = await hrFor(db, today, employeeId, isNotManager)
  await tell(db, today, and(who, wasNotAsked(news.path)), news)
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
  if (!earlier) await saveFor(db, today, who, email)
}

/**
 * Tells admins about a request that waits while HR is away, unless they heard
 * about it before.
 */
export async function tellStandIns(
  db: Database,
  today: string,
  requestId: string
): Promise<void> {
  const { employeeId, email, news } = await askToAnswer(
    db,
    requestId,
    "request_unanswered",
    ", and HR is away"
  )
  const who = and(
    isStandIn(db),
    or(isNull(users.employeeId), ne(users.employeeId, employeeId))
  )
  await tell(db, today, and(who, wasNotAsked(news.path)), news)
  await saveFor(
    db,
    today,
    and(
      who,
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

/** Whoever answers for HR about this person, for a query on users. */
export async function hrFor(
  db: Database,
  today: string,
  employeeId: string,
  who?: SQL,
  /** An admin answers these while HR is away. */
  hasStandIn = true
): Promise<SQL | undefined> {
  const isSomeoneElse = and(
    or(isNull(users.employeeId), ne(users.employeeId, employeeId)),
    who
  )
  const isAnyone = async (wanted: SQL | undefined) =>
    (await findUsers(db, today, wanted).limit(1)).length > 0

  const isForAdmins = await isInHr(db, employeeId)
  if (hasStandIn && !isForAdmins && (await isHrAway(db, today))) {
    const admins = and(isSomeoneElse, isStandIn(db))
    if (await isAnyone(admins)) return admins
  }
  const hr = and(isSomeoneElse, hasRole(db, "hr"))
  if (!isForAdmins || (await isAnyone(hr))) return hr
  return and(isSomeoneElse, hasRole(db, "admin"))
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
export async function tellAnswer(
  db: Database,
  today: string,
  actor: Actor,
  requestId: string
): Promise<void> {
  const request = await describe(db, requestId)
  const answeredBy = await nameOfActor(db, actor)
  const answer = request.status === "approved" ? "approved" : "refused"
  const words = requestWords[request.kind]
  const path = `/requests/${requestId}`
  const isThem = eq(users.employeeId, request.employeeId)

  await settle(db, `/approvals/${requestId}`)
  await tell(db, today, isThem, {
    kind:
      request.kind === "profile_change"
        ? "change_answered"
        : "request_answered",
    by: actor.userId,
    text: `${answer} your ${request.thing}`,
    detail: request.detail,
    path,
    status: answer,
  })
  if (request.managerApprovedBy) {
    await tell(db, today, eq(users.id, request.managerApprovedBy), {
      kind: "request_final",
      by: actor.userId,
      text: `${answer} the ${request.thing} of ${request.name}, which you approved`,
      detail: request.detail,
      path,
      status: answer,
    })
  }
  await saveFor(db, today, isThem, {
    kind: "request_answered",
    subject: `Your ${words} was ${answer}`,
    text: `${answeredBy} ${answer} your ${words}.`,
    button: "Open the request",
    path,
  })
}

/** A holiday was added or removed on days of approved leave. */
export async function tellLeaveDaysChanged(
  db: Database,
  today: string,
  employeeId: string,
  requestId: string
): Promise<void> {
  await tell(db, today, eq(users.employeeId, employeeId), {
    kind: "leave_days_changed",
    by: null,
    text: "A holiday changed your leave",
    detail: (await describe(db, requestId)).detail,
    path: `/requests/${requestId}`,
  })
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
export async function tellEntered(
  db: Database,
  today: string,
  actor: Actor,
  requestId: string
): Promise<void> {
  await tellBoth(db, today, actor, requestId, ({ kind, thing }) => {
    const words = kind === "leave" ? "Leave" : "A change to attendance"
    return {
      subject: `${words} was entered`,
      ownText: "If it isn't right, please tell HR.",
      own: { kind: "request_entered", text: `entered ${thing} for you` },
      team: {
        kind: "team_entered",
        text: (name) => `entered ${thing} for ${name}`,
      },
    }
  })
}

/**
 * Tells the person and their manager, except for whoever cancelled it. HR hears
 * when people cancel their own.
 */
export async function tellCancelledLeave(
  db: Database,
  today: string,
  actor: Actor,
  requestId: string
): Promise<void> {
  const { employeeId, detail } = await tellBoth(
    db,
    today,
    actor,
    requestId,
    ({ isOwn }) => ({
      subject: "Approved leave was cancelled",
      ownText: "The days are back in your balance.",
      own: { kind: "leave_cancelled", text: "cancelled your leave" },
      team: {
        kind: "leave_cancelled",
        text: (name) =>
          isOwn ? "cancelled their leave" : `cancelled the leave of ${name}`,
      },
    })
  )
  if (employeeId !== actor.employeeId) return
  const path = `/requests/${requestId}`
  await tell(
    db,
    today,
    and(await hrFor(db, today, employeeId), wasNotTold(path)),
    {
      kind: "own_leave_cancelled",
      by: actor.userId,
      text: "cancelled their approved leave",
      detail,
      path,
      status: "cancelled",
    }
  )
}

/** Someone came back early. */
export async function tellShortenedLeave(
  db: Database,
  today: string,
  actor: Actor,
  requestId: string
): Promise<void> {
  await tellBoth(db, today, actor, requestId, () => ({
    subject: "Approved leave was shortened",
    ownText:
      "The days that are left over are back in your balance. If it isn't right, please tell HR.",
    own: { kind: "request_entered", text: "shortened your leave" },
    team: {
      kind: "team_entered",
      text: (name) => `shortened the leave of ${name}`,
    },
  }))
}

/** Something that is done already. The manager doesn't have to do anything. */
async function tellBoth(
  db: Database,
  today: string,
  actor: Actor,
  requestId: string,
  wordsFor: (
    request: Awaited<ReturnType<typeof describe>> & { isOwn: boolean }
  ) => {
    subject: string
    ownText: string
    own: Pick<NewsToTell, "kind" | "text">
    team: { kind: NewsKind; text: (name: string) => string }
  }
) {
  const about = await describe(db, requestId)
  const { employeeId, name, detail } = about
  const jobs = currentJobs(db, today)
  const [job] = await db
    .select({ managerId: jobs.managerId })
    .from(jobs)
    .where(eq(jobs.employeeId, employeeId))
  const { subject, ownText, own, team } = wordsFor({
    ...about,
    isOwn: employeeId === actor.employeeId,
  })
  const path = `/requests/${requestId}`
  const send = async (
    toEmployee: string,
    forWhom: string,
    text: string,
    news: Pick<NewsToTell, "kind" | "text">
  ) => {
    const isThem = eq(users.employeeId, toEmployee)
    await tell(db, today, isThem, {
      ...news,
      by: actor.userId,
      detail,
      path,
      ...(news.kind === "leave_cancelled" && { status: "cancelled" }),
    })
    await saveFor(db, today, and(isThem, ne(users.id, actor.userId)), {
      kind: "request_answered",
      subject: `${subject} for ${forWhom}`,
      text: `${subject} for ${forWhom}. ${text}`,
      button: "See the details",
      path,
    })
  }

  await send(employeeId, "you", ownText, own)
  if (job?.managerId) {
    await send(job.managerId, name, "You don't have to do anything.", {
      kind: team.kind,
      text: team.text(name),
    })
  }
  return about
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
