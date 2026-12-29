import { asc, eq } from "drizzle-orm"
import { z } from "zod"

import { activityLog, holidays, leaveTypes, officeSettings } from "../db/schema"
import {
  leaveGrants,
  type Holiday,
  type LeaveSettings,
} from "../shared/leave-settings"
import { officeToday } from "../shared/today"
import { requireHr, type Actor } from "./actor"
import type { Database } from "./database"
import { recountLeave } from "./holiday-leave"
import { explainRefusals, parseInput } from "./input"
import { adjustYearlyGrants } from "./leave-entries"
import { Refusal } from "./refusal"

const longestHoliday = 14

const days = z.number().multipleOf(0.5).min(0.5).max(366)
const shared = {
  name: z.string().trim().min(1).max(100),
  countsDaysOff: z.boolean(),
  partFirstYear: z.boolean(),
  instructions: z
    .string()
    .trim()
    .max(300)
    .nullable()
    .transform((text) => text || null),
}
const numbers = {
  daysPerYear: days.nullable(),
  workDaysPerDay: z.int().min(1).max(366).nullable(),
  mostDays: days.nullable(),
}
const numbersFor = {
  yearly: ["daysPerYear"],
  earned: ["workDaysPerDay", "mostDays"],
  none: [],
} as const satisfies Record<
  (typeof leaveGrants)[number],
  readonly (keyof typeof numbers)[]
>

const newType = z.strictObject({
  ...shared,
  ...numbers,
  grant: z.enum(leaveGrants),
})
const typeChange = z
  .strictObject({ ...shared, ...numbers, active: z.boolean() })
  .partial()

/** Each way of giving days needs its own numbers, and no others. */
function requireNumbers(
  type: Pick<
    z.output<typeof newType>,
    "grant" | "partFirstYear" | keyof typeof numbers
  >
) {
  if (type.partFirstYear && type.grant !== "yearly") {
    throw new Refusal("invalid", ["partFirstYear"])
  }
  const needed: readonly string[] = numbersFor[type.grant]
  const wrong = (Object.keys(numbers) as (keyof typeof numbers)[]).filter(
    (field) => needed.includes(field) !== (type[field] !== null)
  )
  if (wrong.length > 0) throw new Refusal("invalid", wrong)
}

/** Oldest first. */
export const getHolidays = (db: Database): Promise<Holiday[]> =>
  db.select().from(holidays).orderBy(asc(holidays.date))

export async function getLeaveSettings(db: Database): Promise<LeaveSettings> {
  const types = await db
    .select({
      id: leaveTypes.id,
      name: leaveTypes.name,
      grant: leaveTypes.grant,
      daysPerYear: leaveTypes.daysPerYear,
      workDaysPerDay: leaveTypes.workDaysPerDay,
      mostDays: leaveTypes.mostDays,
      partFirstYear: leaveTypes.partFirstYear,
      countsDaysOff: leaveTypes.countsDaysOff,
      instructions: leaveTypes.instructions,
      active: leaveTypes.active,
    })
    .from(leaveTypes)
    .orderBy(asc(leaveTypes.createdAt), asc(leaveTypes.name))
  const [office] = await db.select().from(officeSettings)
  return {
    types,
    holidays: await getHolidays(db),
    weekend: office.weekend,
    startsOn: office.leaveStartsOn,
  }
}

export async function addLeaveType(
  db: Database,
  actor: Actor,
  input: unknown
): Promise<void> {
  requireHr(actor)
  const type = parseInput(newType, input)
  requireNumbers(type)

  await explainRefusals(
    db.transaction(async (tx) => {
      const [{ id }] = await tx
        .insert(leaveTypes)
        .values(type)
        .returning({ id: leaveTypes.id })
      await tx.insert(activityLog).values({
        actorId: actor.userId,
        action: "leave_type.added",
        details: { id, field: type.name, type },
      })
    })
  )
}

export async function changeLeaveType(
  db: Database,
  actor: Actor,
  id: string,
  input: unknown
): Promise<void> {
  requireHr(actor)
  const changes = parseInput(typeChange, input)
  if (Object.keys(changes).length === 0) throw new Refusal("nothing_changed")

  await explainRefusals(
    db.transaction(async (tx) => {
      const [type] = await tx
        .select()
        .from(leaveTypes)
        .where(eq(leaveTypes.id, id))
        .for("update")
      if (!type) throw new Refusal("not_found")
      const changed = { ...type, ...changes }
      requireNumbers(changed)

      await tx.update(leaveTypes).set(changes).where(eq(leaveTypes.id, id))
      await adjustYearlyGrants(tx, type, changed, actor.userId)
      await tx.insert(activityLog).values({
        actorId: actor.userId,
        action: "leave_type.changed",
        details: { id, field: changes.name ?? type.name, changes },
      })
    })
  )
}

export const newHoliday = z
  .strictObject({
    name: z.string().trim().min(1).max(100),
    startsOn: z.iso.date(),
    endsOn: z.iso.date(),
  })
  .refine(
    ({ startsOn, endsOn }) => {
      const length = datesBetween(startsOn, endsOn, longestHoliday + 1).length
      return length >= 1 && length <= longestHoliday
    },
    { path: ["endsOn"] }
  )

/** Every date from the first to the last, but never more than the limit. */
function datesBetween(first: string, last: string, limit: number): string[] {
  const dates: string[] = []
  const day = new Date(`${first}T00:00:00Z`)
  // The form is checked as a whole even when this is not a date.
  if (Number.isNaN(day.getTime())) return dates
  while (dates.length < limit) {
    const date = day.toISOString().slice(0, 10)
    if (date > last) break
    dates.push(date)
    day.setUTCDate(day.getUTCDate() + 1)
  }
  return dates
}

type NewHoliday = z.output<typeof newHoliday>

export const datesOf = ({ startsOn, endsOn }: NewHoliday) =>
  datesBetween(startsOn, endsOn, longestHoliday)

export async function addHoliday(
  db: Database,
  actor: Actor,
  input: unknown
): Promise<void> {
  requireHr(actor)
  const holiday = parseInput(newHoliday, input)
  await db.transaction((tx) => saveHoliday(tx, actor, holiday))
}

/**
 * One row for each day, inside the caller's transaction. The caller checks who
 * may do it.
 */
export async function saveHoliday(
  tx: Database,
  actor: Actor,
  holiday: NewHoliday
): Promise<void> {
  const { name, startsOn, endsOn } = holiday
  const dates = datesOf(holiday)
  const added = await tx
    .insert(holidays)
    .values(dates.map((date) => ({ date, name })))
    .onConflictDoNothing()
    .returning({ date: holidays.date })
  if (added.length < dates.length) {
    throw new Refusal("date_conflict", ["startsOn"])
  }
  await recountLeave(tx, actor, officeToday(), {
    isHoliday: true,
    name,
    dates,
  })
  await tx.insert(activityLog).values({
    actorId: actor.userId,
    action: "holiday.added",
    details: { field: name, startsOn, endsOn },
  })
}

export async function removeHoliday(
  db: Database,
  actor: Actor,
  input: string
): Promise<void> {
  requireHr(actor)
  const date = parseInput(z.iso.date(), input)

  await db.transaction(async (tx) => {
    const [holiday] = await tx
      .delete(holidays)
      .where(eq(holidays.date, date))
      .returning()
    if (!holiday) throw new Refusal("not_found")
    await recountLeave(tx, actor, officeToday(), {
      isHoliday: false,
      name: holiday.name,
      dates: [date],
    })
    await tx.insert(activityLog).values({
      actorId: actor.userId,
      action: "holiday.removed",
      details: { field: holiday.name, date },
    })
  })
}

const workingWeek = z
  .strictObject({
    // At least one working day has to stay.
    weekend: z
      .array(z.int().min(0).max(6))
      .max(6)
      .transform((list) => [...new Set(list)].sort()),
    startsOn: z.iso.date(),
  })
  .partial()

export async function changeWorkingWeek(
  db: Database,
  actor: Actor,
  input: unknown
): Promise<void> {
  requireHr(actor)
  const { weekend, startsOn } = parseInput(workingWeek, input)
  if (!weekend && !startsOn) throw new Refusal("nothing_changed")

  await db.transaction(async (tx) => {
    await tx
      .update(officeSettings)
      .set({ weekend, leaveStartsOn: startsOn })
      .where(eq(officeSettings.id, true))
    await tx.insert(activityLog).values({
      actorId: actor.userId,
      action: "working_week.changed",
      details: { weekend, startsOn },
    })
  })
}
