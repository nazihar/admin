import { and, eq, inArray, isNotNull, isNull, max, not, sql } from "drizzle-orm"

import {
  emails,
  holidays,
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
    .where(
      and(
        eq(emails.kind, "request_sent"),
        isNotNull(emails.sentAt),
        eq(requests.status, "pending"),
        isNull(users.disabledAt),
        not(isAwayOn(users.employeeId, today))
      )
    )
    .groupBy(users.id, requests.id)
  if (asked.length === 0) return

  const isLate = (askedAt: Date, on: string) =>
    workingDates(addDays(officeToday(askedAt), 1), addDays(on, -1), office)
      .length >= daysToAnswer

  const userIds = [...new Set(asked.map(({ userId }) => userId))]
  const reminders = new Map(
    (
      await db
        .select({ userId: emails.userId, at: max(emails.createdAt) })
        .from(emails)
        .where(
          and(eq(emails.kind, "reminder"), inArray(emails.userId, userIds))
        )
        .groupBy(emails.userId)
    ).map(({ userId, at }) => [userId, at])
  )
  const roles = await db
    .select()
    .from(userRoles)
    .where(inArray(userRoles.userId, userIds))

  for (const userId of userIds) {
    const theirs = asked.filter((one) => one.userId === userId)
    const late = theirs.filter(({ askedAt }) => isLate(askedAt, today))
    if (late.length === 0) continue

    // The same list as on their page, so it follows who has to answer now.
    const actor = {
      userId,
      employeeId: theirs[0].employeeId,
      roles: roles
        .filter((role) => role.userId === userId)
        .map(({ role }) => role),
    }
    const { toDecide } = await listRequests(db, actor, today)
    const canAnswer = new Set(toDecide.map(({ id }) => id))
    const waiting = late.filter(({ requestId }) => canAnswer.has(requestId))

    // Each reminder was about everything that was late by then.
    const last = reminders.get(userId)
    const isNew = waiting.some(
      ({ askedAt }) => !last || !isLate(askedAt, officeToday(last))
    )
    if (isNew) {
      await emailReminder(
        db,
        today,
        userId,
        waiting.map(({ requestId }) => requestId)
      )
    }
  }
}
