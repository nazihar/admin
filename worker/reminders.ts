import { and, eq, gte, inArray, isNotNull, isNull, not, sql } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import {
  emails,
  employees,
  holidays,
  memoSteps,
  memos,
  memoVersions,
  officeRequests,
  officeSettings,
  requests,
  userRoles,
  users,
} from "../db/schema"
import { addDays, workingDates } from "../shared/leave-days"
import { officeToday } from "../shared/today"
import { isAwayOn } from "./approvers"
import type { Database } from "./database"
import { emailReminder, pathToAnswer } from "./emails"
import { worksForIt } from "./has-role"
import { memoPathOf } from "./memo-emails"
import { asksToAnswerOffice, officeListPath } from "./office-emails"
import { findOfficeWork } from "./office-requests"
import { listRequests } from "./request-lists"

/** Whole working days to answer, after the day of the first email. */
const daysToAnswer = 2

/**
 * Reminds people once about each request or memo that they were asked to answer and
 * still can. They get one email for all of them, on a working day.
 */
export async function remindApprovers(
  db: Database,
  today: string
): Promise<void> {
  const [{ weekend }] = await db
    .select({ weekend: officeSettings.weekend })
    .from(officeSettings)
  const office = {
    weekend,
    holidays: new Set(
      (await db.select({ date: holidays.date }).from(holidays)).map(
        ({ date }) => date
      )
    ),
  }
  if (workingDates(today, today, office).length === 0) return

  // The time counts from the email, so nobody is reminded of news they didn't
  // get. The latest one counts, because a manager can be asked again as HR.
  const isAsking = and(
    eq(emails.kind, "request_sent"),
    isNotNull(emails.sentAt),
    isNull(users.disabledAt),
    not(isAwayOn(users.employeeId, today))
  )
  const asked = await db
    .select({
      userId: users.id,
      employeeId: users.employeeId,
      requestId: requests.id,
      askedAt: sql`max(${emails.sentAt})`.mapWith(emails.sentAt),
    })
    .from(emails)
    .innerJoin(users, eq(users.id, emails.userId))
    .innerJoin(requests, eq(emails.path, pathToAnswer(requests.id)))
    .where(and(isAsking, eq(requests.status, "pending")))
    .groupBy(users.id, requests.id)
  asked.push(
    ...(await db
      .select({
        userId: users.id,
        employeeId: users.employeeId,
        requestId: officeRequests.id,
        askedAt: sql`max(${emails.sentAt})`.mapWith(emails.sentAt),
      })
      .from(emails)
      .innerJoin(users, eq(users.id, emails.userId))
      .innerJoin(officeRequests, asksToAnswerOffice(officeRequests.id))
      .where(
        and(
          isAsking,
          inArray(officeRequests.status, ["pending", "new", "in_progress"])
        )
      )
      .groupBy(users.id, officeRequests.id))
  )
  const newer = alias(memoVersions, "newer")
  const earlier = alias(memoSteps, "earlier")
  const askedToSign = await db
    .select({
      userId: users.id,
      employeeId: users.employeeId,
      requestId: memoVersions.id,
      memoId: memos.id,
      initiator: employees.fullName,
      askedAt: sql`max(${emails.sentAt})`.mapWith(emails.sentAt),
    })
    .from(memoSteps)
    .innerJoin(memoVersions, eq(memoVersions.id, memoSteps.versionId))
    .innerJoin(memos, eq(memos.id, memoVersions.memoId))
    .innerJoin(employees, eq(employees.id, memos.initiatorId))
    .innerJoin(users, eq(users.employeeId, memoSteps.employeeId))
    .innerJoin(
      emails,
      and(
        eq(emails.userId, users.id),
        eq(emails.kind, "memo"),
        eq(emails.path, memoPathOf(memos.id)),
        // Not the one about an earlier version. The two clocks can differ.
        gte(
          emails.createdAt,
          sql`${memoVersions.publishedAt} - interval '1 minute'`
        )
      )
    )
    .where(
      and(
        isNotNull(emails.sentAt),
        isNull(users.disabledAt),
        not(isAwayOn(users.employeeId, today)),
        eq(memos.status, "waiting"),
        // Only the last version, and the first who hasn't signed it.
        isNull(memoSteps.signedAt),
        sql`not exists (
          select 1 from ${memoVersions} as newer
          where ${newer.memoId} = ${memos.id}
            and ${newer.version} > ${memoVersions.version}
        )`,
        sql`not exists (
          select 1 from ${memoSteps} as earlier
          where ${earlier.versionId} = ${memoVersions.id}
            and ${earlier.position} < ${memoSteps.position}
            and ${earlier.signedAt} is null
        )`
      )
    )
    .groupBy(users.id, memoVersions.id, memos.id, employees.fullName)
  asked.push(...askedToSign)
  if (asked.length === 0) return

  const isLate = (askedAt: Date) =>
    workingDates(addDays(officeToday(askedAt), 1), addDays(today, -1), office)
      .length >= daysToAnswer

  const userIds = [...new Set(asked.map(({ userId }) => userId))]
  const reminders = await db
    .select({ userId: emails.userId, requestIds: emails.requestIds })
    .from(emails)
    .where(and(eq(emails.kind, "reminder"), inArray(emails.userId, userIds)))
  const roles = await db
    .select()
    .from(userRoles)
    .where(inArray(userRoles.userId, userIds))

  for (const userId of userIds) {
    const theirs = asked.filter((one) => one.userId === userId)
    const late = theirs.filter(({ askedAt }) => isLate(askedAt))
    if (late.length === 0) continue

    // The same lists as on their pages, so it follows who has to answer now.
    const actor = {
      userId,
      employeeId: theirs[0].employeeId,
      roles: roles
        .filter((role) => role.userId === userId)
        .map(({ role }) => role),
    }
    const { toDecide } = await listRequests(db, actor, today)
    const officeWork = (await worksForIt(db, actor, today))
      ? await findOfficeWork(db, today)
      : []
    const isLateFor = new Set(late.map(({ requestId }) => requestId))
    const waiting = [
      ...toDecide.map((request) => ({ ...request, list: "/approvals" })),
      ...officeWork.map((request) => ({ ...request, list: officeListPath })),
      ...askedToSign
        .filter((memo) => memo.userId === userId)
        .map(({ requestId, memoId, initiator }) => ({
          kind: "memo" as const,
          id: requestId,
          memoId,
          initiator,
          list: "/memos",
        })),
    ].filter(({ id }) => isLateFor.has(id))

    const reminded = new Set(
      reminders
        .filter((reminder) => reminder.userId === userId)
        .flatMap(({ requestIds }) => requestIds)
    )
    const isNew = waiting.some(({ id }) => !reminded.has(id))
    if (isNew) {
      await emailReminder(db, today, userId, waiting)
    }
  }
}
