import { inArray } from "drizzle-orm"
import { z } from "zod"

import { holidays } from "../db/schema"
import type {
  HolidayImportProblem,
  HolidayImportResult,
} from "../shared/holiday-import"
import { requireHr, type Actor } from "./actor"
import type { Database } from "./database"
import { parseInput } from "./input"
import { datesOf, newHoliday, saveHoliday } from "./leave-settings"

/** More than any year has. */
const mostHolidays = 100

const importInput = z.strictObject({
  holidays: z.array(z.unknown()).min(1).max(mostHolidays),
  /** False only checks the list and saves nothing. */
  save: z.boolean(),
})

/** A holiday without a last day is a single day. */
const importedHoliday = z.preprocess(
  (row) =>
    typeof row === "object" && row !== null && !("endsOn" in row)
      ? { ...row, endsOn: (row as { startsOn?: unknown }).startsOn }
      : row,
  newHoliday
)

/** Checks every holiday in the list, then adds all of them or none. */
export async function importHolidays(
  db: Database,
  actor: Actor,
  input: unknown
): Promise<HolidayImportResult> {
  requireHr(actor)
  const { holidays: sent, save } = parseInput(importInput, input)

  const found: { row: number; holiday: z.output<typeof newHoliday> }[] = []
  const problems: HolidayImportProblem[] = []
  sent.forEach((value, row) => {
    const parsed = importedHoliday.safeParse(value)
    if (parsed.success) {
      found.push({ row, holiday: parsed.data })
      return
    }
    const fields = new Set(parsed.error.issues.map(({ path }) => path[0]))
    // Without a first day, the last day is missing too.
    if (fields.has("startsOn")) fields.delete("endsOn")
    for (const field of fields) {
      problems.push({ row, field: String(field), code: "invalid" })
    }
  })

  const dates = found.flatMap(({ holiday }) => datesOf(holiday))
  const taken = new Set(
    dates.length === 0
      ? []
      : (
          await db
            .select({ date: holidays.date })
            .from(holidays)
            .where(inArray(holidays.date, dates))
        ).map(({ date }) => date)
  )
  const seen = new Set<string>()
  for (const { row, holiday } of found) {
    const days = datesOf(holiday)
    if (days.some((date) => taken.has(date))) {
      problems.push({ row, field: "startsOn", code: "taken" })
    } else if (days.some((date) => seen.has(date))) {
      problems.push({ row, field: "startsOn", code: "repeated" })
    }
    for (const date of days) seen.add(date)
  }
  problems.sort((one, other) => one.row - other.row)

  const added = save && problems.length === 0
  if (added) {
    await db.transaction(async (tx) => {
      for (const { holiday } of found) await saveHoliday(tx, actor, holiday)
    })
  }
  return { problems, added }
}
