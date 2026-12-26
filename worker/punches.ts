import {
  and,
  asc,
  count,
  desc,
  eq,
  isNull,
  max,
  ne,
  sql,
  type SQL,
} from "drizzle-orm"
import { z } from "zod"

import {
  activityLog,
  deviceNumbers,
  employees,
  officeSettings,
  punches,
} from "../db/schema"
import {
  isRealTime,
  mostPunches,
  plainDeviceNumber,
  type Punch,
  type PunchesAdded,
  type UnknownNumbers,
} from "../shared/punches"
import { officeTimeZone } from "../shared/today"
import { requireHr, type Actor } from "./actor"
import { currentStatuses } from "./current"
import type { Database } from "./database"
import { parseInput } from "./input"

const punchList = z.strictObject({
  punches: z
    .array(
      z.tuple([
        z.string().regex(/^[0-9A-Za-z]{1,24}$/),
        z
          .string()
          .regex(/^20\d{2}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
          .refine(isRealTime),
      ])
    )
    .min(1)
    .max(mostPunches),
})

/** Adds the punches that are not saved yet. Answers how many these were. */
async function insertPunches(
  db: Database,
  list: readonly Punch[],
  condition?: SQL
): Promise<number> {
  const rows = list.map(([deviceNumber, at]) => ({
    number: plainDeviceNumber(deviceNumber),
    at,
  }))
  // The database does the work, because a request may use little time here.
  const saved = await db
    .insert(punches)
    .select(
      sql`
        select sent.number, sent.at at time zone ${officeTimeZone},
          ${employees.id}, now()
        from jsonb_to_recordset(${JSON.stringify(rows)}::jsonb)
          as sent(number text, at timestamp)
        left join ${deviceNumbers}
          on ${deviceNumbers.deviceNumber} = sent.number
        left join ${employees}
          on ${employees.id} = ${deviceNumbers.employeeId}
          and ${employees.joiningDate} <= sent.at::date
        where ${condition ?? sql`true`}`
    )
    .onConflictDoNothing()
    .returning({ number: punches.deviceNumber })
  return saved.length
}

/** Saves the punches of a device's file, which HR imports. */
export async function addPunches(
  db: Database,
  actor: Actor,
  input: unknown
): Promise<PunchesAdded> {
  requireHr(actor)
  const list = parseInput(punchList, input).punches

  return db.transaction(async (tx) => {
    const added = await insertPunches(tx, list)
    if (added > 0) {
      await tx.insert(activityLog).values({
        actorId: actor.userId,
        action: "punches.imported",
        details: { count: added },
      })
    }
    return { added }
  })
}

/**
 * Saves the punches that a device sent by itself. A new device sends all it
 * remembers, so days before attendance is counted are left out.
 */
export const addDevicePunches = (db: Database, list: readonly Punch[]) =>
  insertPunches(
    db,
    list,
    sql`sent.at::date >= (select ${officeSettings.attendanceStartsOn} from ${officeSettings})`
  )

/** Gives someone the punches with their number that nobody has yet. */
export async function claimPunches(
  db: Database,
  person: { id: string; joiningDate: string },
  deviceNumber: string
): Promise<void> {
  await db
    .update(punches)
    .set({ employeeId: person.id })
    .where(
      and(
        eq(punches.deviceNumber, deviceNumber),
        isNull(punches.employeeId),
        sql`${punches.punchedAt} >= ${person.joiningDate}::timestamp at time zone ${officeTimeZone}`
      )
    )
}

export async function releasePunches(
  db: Database,
  employeeId: string,
  deviceNumber: string
): Promise<void> {
  await db
    .update(punches)
    .set({ employeeId: null })
    .where(
      and(
        eq(punches.deviceNumber, deviceNumber),
        eq(punches.employeeId, employeeId)
      )
    )
}

/** Numbers that are still to be matched. Those of past holders are left out. */
export async function getUnknownNumbers(
  db: Database,
  actor: Actor,
  today: string
): Promise<UnknownNumbers> {
  requireHr(actor)
  const numbers = await db
    .select({
      deviceNumber: punches.deviceNumber,
      punches: count(),
      lastOn: sql<string>`(${max(punches.punchedAt)} at time zone ${officeTimeZone})::date::text`,
    })
    .from(punches)
    .leftJoin(
      deviceNumbers,
      eq(deviceNumbers.deviceNumber, punches.deviceNumber)
    )
    .where(and(isNull(punches.employeeId), isNull(deviceNumbers.employeeId)))
    .groupBy(punches.deviceNumber)
    .orderBy(desc(max(punches.punchedAt)), asc(punches.deviceNumber))

  const statuses = currentStatuses(db, today)
  const people = await db
    .select({ code: employees.code, fullName: employees.fullName })
    .from(employees)
    .innerJoin(statuses, eq(statuses.employeeId, employees.id))
    .leftJoin(deviceNumbers, eq(deviceNumbers.employeeId, employees.id))
    .where(
      and(
        ne(statuses.status, "left"),
        isNull(deviceNumbers.employeeId),
        actor.employeeId ? ne(employees.id, actor.employeeId) : undefined
      )
    )
    .orderBy(asc(employees.number))
  return { numbers, people }
}
