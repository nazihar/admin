import { z } from "zod"

import { leaveEntries } from "../db/schema"
import { canView } from "../shared/access"
import type { EmployeeLeave } from "../shared/leave"
import { yearOf } from "../shared/leave-days"
import { officeToday } from "../shared/today"
import { log, openRecord, type Context } from "./editing"
import { parseInput } from "./input"
import { balanceOf, bringUpToDate, entriesOf } from "./leave-entries"
import { getLeaveSettings } from "./leave-settings"
import { Refusal } from "./refusal"

export async function getEmployeeLeave(
  context: Context
): Promise<EmployeeLeave> {
  return context.db.transaction(async (tx) => {
    const person = await openRecord(tx, context, ["leave"], canView)
    const settings = await getLeaveSettings(tx)
    const entries = await bringUpToDate(tx, person, settings, context.today)
    const year = yearOf(context.today)

    return {
      code: person.code,
      fullName: person.fullName,
      canCorrect:
        context.actor.roles.includes("hr") &&
        context.actor.employeeId !== person.id,
      balances: settings.types
        .map(({ id, name, grant, instructions, active }) => {
          const type = { id, name, grant, instructions, active }
          const own = entriesOf(entries, type, year)
          return {
            type,
            left: grant === "none" ? null : balanceOf(own, type, year),
            entries: own.toReversed().map((entry) => ({
              id: entry.id,
              kind: entry.kind,
              days: entry.days,
              note: entry.note,
              date: officeToday(entry.createdAt),
            })),
          }
        })
        .filter(({ type, entries }) => type.active || entries.length > 0),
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
      field: type.name,
      days,
    })
  })
}
