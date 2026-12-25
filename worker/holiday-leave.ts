import { and, asc, eq, gte, inArray, lte } from "drizzle-orm"

import {
  holidays,
  leaveEntries,
  leaveRequests,
  leaveTypes,
  officeSettings,
  requests,
} from "../db/schema"
import { leaveDaysByYear, workingDates, yearOf } from "../shared/leave-days"
import type { Actor } from "./actor"
import type { Database } from "./database"
import { emailLeaveDaysChanged } from "./emails"

/**
 * Holidays can be announced or moved after people asked for leave. Leave that
 * was already sent then uses fewer or more days, and approved leave also gives
 * the difference back or takes it off. Call it after the change, in the same
 * transaction.
 */
export async function recountLeave(
  db: Database,
  actor: Actor,
  today: string,
  change: { isHoliday: boolean; name: string; dates: string[] }
): Promise<void> {
  const [{ weekend }] = await db
    .select({ weekend: officeSettings.weekend })
    .from(officeSettings)
  // A holiday on a weekend changes nothing.
  const dates = change.dates
    .filter(
      (date) =>
        workingDates(date, date, { weekend, holidays: new Set() }).length > 0
    )
    .sort()
  if (dates.length === 0) return

  // Locked in one order, so that nobody answers or cancels them meanwhile.
  const found = await db
    .select({ id: requests.id })
    .from(requests)
    .innerJoin(leaveRequests, eq(leaveRequests.requestId, requests.id))
    .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.typeId))
    .where(
      and(
        inArray(requests.status, ["pending", "approved"]),
        eq(leaveTypes.countsDaysOff, false),
        lte(leaveRequests.startsOn, dates.at(-1)!),
        gte(leaveRequests.endsOn, dates[0])
      )
    )
    .orderBy(asc(requests.id))
    .for("update", { of: requests })
  if (found.length === 0) return

  const leaves = await db
    .select({
      requestId: requests.id,
      status: requests.status,
      employeeId: requests.employeeId,
      typeId: leaveRequests.typeId,
      startsOn: leaveRequests.startsOn,
      endsOn: leaveRequests.endsOn,
      halfDay: leaveRequests.halfDay,
      daysByYear: leaveRequests.daysByYear,
    })
    .from(requests)
    .innerJoin(leaveRequests, eq(leaveRequests.requestId, requests.id))
    .where(
      and(
        inArray(
          requests.id,
          found.map(({ id }) => id)
        ),
        inArray(requests.status, ["pending", "approved"])
      )
    )

  const office = {
    weekend,
    holidays: new Set(
      (await db.select({ date: holidays.date }).from(holidays)).map(
        ({ date }) => date
      )
    ),
  }

  for (const leave of leaves) {
    const before = leave.daysByYear
    const daysByYear = { ...before }
    for (const date of dates) {
      if (date < leave.startsOn || date > leave.endsOn) continue
      const year = yearOf(date)
      const day = leave.halfDay ? 0.5 : 1
      const days = daysByYear[year] ?? 0
      daysByYear[year] = change.isHoliday ? Math.max(0, days - day) : days + day
    }
    // The weekend may have changed since the leave was counted. Then some of
    // these days were never counted, or are counted already.
    const now = leaveDaysByYear(leave, false, office)
    for (const [year, days] of Object.entries(daysByYear)) {
      const [old, exact] = [before[year] ?? 0, now[year] ?? 0]
      daysByYear[year] = change.isHoliday
        ? Math.min(old, Math.max(days, exact))
        : Math.max(old, Math.min(days, exact))
    }
    const entries = Object.entries(daysByYear).flatMap(([year, days]) => {
      const difference = (before[year] ?? 0) - days
      return difference === 0
        ? []
        : [
            {
              employeeId: leave.employeeId,
              typeId: leave.typeId,
              kind: difference > 0 ? ("returned" as const) : ("used" as const),
              requestId: leave.requestId,
              year: Number(year),
              days: difference,
              note: change.isHoliday
                ? `${change.name} is a holiday`
                : `${change.name} is no longer a holiday`,
              createdBy: actor.userId,
            },
          ]
    })
    if (entries.length === 0) continue

    await db
      .update(leaveRequests)
      .set({ daysByYear })
      .where(eq(leaveRequests.requestId, leave.requestId))
    if (leave.status === "approved") {
      await db.insert(leaveEntries).values(entries)
      await emailLeaveDaysChanged(db, today, leave.employeeId, leave.requestId)
    }
  }
}
