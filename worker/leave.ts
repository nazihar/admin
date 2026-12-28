import { eq } from "drizzle-orm"
import { z } from "zod"

import { leaveEntries, leaveRequests, requests } from "../db/schema"
import { canView } from "../shared/access"
import type { EmployeeLeave } from "../shared/leave"
import { yearOf } from "../shared/leave-days"
import { officeToday } from "../shared/today"
import { log, openRecord, type Context } from "./editing"
import { parseInput } from "./input"
import { balanceOf, bringUpToDate, entriesOf } from "./leave-entries"
import { findOpenLeave, waitingDays } from "./leave-requests"
import { getLeaveSettings } from "./leave-settings"
import { Refusal } from "./refusal"
import { canDecideAsHr } from "./requests"

const leaveQuery = z.strictObject({ year: z.coerce.number().int().optional() })

/** This year's balances, or those of a year that leave can fall in. */
export async function getEmployeeLeave(
  context: Context,
  input: unknown = {}
): Promise<EmployeeLeave> {
  const thisYear = yearOf(context.today)
  const { year = thisYear } = parseInput(leaveQuery, input)
  if (Math.abs(year - thisYear) > 1) throw new Refusal("invalid", ["year"])

  return context.db.transaction(async (tx) => {
    const person = await openRecord(tx, context, ["leave"], canView)
    const settings = await getLeaveSettings(tx)
    const entries = await bringUpToDate(
      tx,
      person,
      settings,
      context.today,
      Math.max(thisYear, year)
    )
    const open = await findOpenLeave(tx, person.id)
    const leaves = await tx
      .select({
        requestId: leaveRequests.requestId,
        startsOn: leaveRequests.startsOn,
        endsOn: leaveRequests.endsOn,
      })
      .from(leaveRequests)
      .innerJoin(requests, eq(requests.id, leaveRequests.requestId))
      .where(eq(requests.employeeId, person.id))

    return {
      code: person.code,
      fullName: person.fullName,
      canCorrect:
        context.actor.employeeId !== person.id &&
        (await canDecideAsHr(tx, context.actor, person.id)),
      balances: settings.types
        // One that isn't used any more shows while it has days in this year.
        .filter(
          (type) => type.active || entriesOf(entries, type, year).length > 0
        )
        .map(({ id, name, grant, countsDaysOff, instructions, active }) => {
          const type = {
            id,
            name,
            grant,
            countsDaysOff,
            instructions,
            active,
          }
          return {
            type,
            left: grant === "none" ? null : balanceOf(entries, type, year),
            waiting: waitingDays(open, type, year),
          }
        }),
      history: entries.toReversed().map((entry) => ({
        id: entry.id,
        typeName:
          settings.types.find(({ id }) => id === entry.typeId)?.name ?? "",
        kind: entry.kind,
        days: entry.days,
        note: entry.note,
        leave:
          leaves.find(({ requestId }) => requestId === entry.requestId) ?? null,
        date: officeToday(entry.createdAt),
      })),
      weekend: settings.weekend,
      holidays: settings.holidays.map(({ date }) => date),
    }
  })
}

const correction = z.strictObject({
  typeId: z.uuid(),
  /** What the balance should be. */
  left: z.number().multipleOf(0.5).min(0).max(366),
  note: z.string().trim().min(1).max(300),
})

/** Also how HR enters the opening balances. */
export async function correctBalance(
  context: Context,
  input: unknown
): Promise<void> {
  await context.db.transaction(async (tx) => {
    const person = await openRecord(tx, context, ["leave"])
    const { typeId, left, note } = parseInput(correction, input)
    const settings = await getLeaveSettings(tx)
    const type = settings.types.find(({ id }) => id === typeId)
    if (!type || type.grant === "none") {
      throw new Refusal("invalid", ["typeId"])
    }

    const year = yearOf(context.today)
    const entries = await bringUpToDate(tx, person, settings, context.today)
    const days = left - balanceOf(entries, type, year)
    if (days === 0) throw new Refusal("nothing_changed")

    await tx.insert(leaveEntries).values({
      employeeId: person.id,
      typeId,
      kind: "corrected",
      year,
      days,
      note,
      createdBy: context.actor.userId,
    })
    await log(tx, context.actor, person.id, "leave.corrected", {
      part: "leave",
      days,
    })
  })
}
