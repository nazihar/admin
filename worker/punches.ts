import { and, asc, count, desc, eq, isNull, max, ne, sql } from "drizzle-orm"
import { z } from "zod"

import { activityLog, deviceNumbers, employees, punches } from "../db/schema"
import {
  mostPunches,
  plainDeviceNumber,
  type PunchesAdded,
  type UnknownNumbers,
} from "../shared/punches"
import { officeTimeZone } from "../shared/today"
import { requireHr, type Actor } from "./actor"
import { currentStatuses } from "./current"
import type { Database } from "./database"
import { parseInput } from "./input"

/** Refuses dates that don't exist, such as 31 February. */
function isRealTime(at: string) {
  const moment = new Date(`${at.replace(" ", "T")}Z`)
  return (
    !Number.isNaN(moment.getTime()) &&
    moment.toISOString().slice(0, 19).replace("T", " ") === at
  )
}

const punchList = z.strictObject({
  punches: z
    .array(
      z.tuple([
        z
          .string()
          .regex(/^[0-9A-Za-z]{1,24}$/)
          .transform(plainDeviceNumber),
        z
          .string()
          .regex(/^20\d{2}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
          .refine(isRealTime),
      ])
    )
    .min(1)
    .max(mostPunches),
})

/** Saves what a device wrote. Punches that are saved already stay as they are. */
export async function addPunches(
  db: Database,
  actor: Actor,
  input: unknown
): Promise<PunchesAdded> {
  requireHr(actor)
  const list = parseInput(punchList, input).punches.map(
    ([deviceNumber, at]) => ({ number: deviceNumber, at })
  )

  return db.transaction(async (tx) => {
    // The database does the work, because a request may use little time here.
    const saved = await tx
      .insert(punches)
      .select(
        sql`
          select sent.number, sent.at at time zone ${officeTimeZone},
            ${employees.id}, now()
          from jsonb_to_recordset(${JSON.stringify(list)}::jsonb)
            as sent(number text, at timestamp)
          left join ${deviceNumbers}
            on ${deviceNumbers.deviceNumber} = sent.number
          left join ${employees}
            on ${employees.id} = ${deviceNumbers.employeeId}
            and ${employees.joiningDate} <= sent.at::date`
      )
      .onConflictDoNothing()
      .returning({ number: punches.deviceNumber })
    const added = saved.length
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
