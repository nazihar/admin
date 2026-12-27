import { and, eq, inArray, isNotNull, isNull, not, sql } from "drizzle-orm"

import {
  emails,
  holidays,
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
import { asksToAnswerOffice, officeListPath } from "./office-emails"
import { findOfficeWork } from "./office-requests"
import { listRequests } from "./request-lists"

/** Whole working days to answer, after the day of the first email. */
const daysToAnswer = 2

/**
 * Reminds people once about each request that they were asked to answer and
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
