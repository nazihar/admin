import { and, asc, desc, eq, gt } from "drizzle-orm"
import { z } from "zod"

import {
  activityLog,
  deviceNumbers,
  deviceUse,
  employeeShifts,
  officeSettings,
  shifts,
  shiftTimes,
} from "../db/schema"
import {
  entryOn,
  type AttendanceSettings,
  type AttendanceSetup,
} from "../shared/attendance-settings"
import { plainDeviceNumber } from "../shared/punches"
import { requireHr, type Actor } from "./actor"
import type { Database } from "./database"
import { log, openRecord, type Context } from "./editing"
import { explainRefusals, parseInput } from "./input"
import { claimPunches, releasePunches } from "./punches"
import { Refusal } from "./refusal"

export async function getAttendanceSettings(
  db: Database
): Promise<AttendanceSettings> {
  const [office] = await db.select().from(officeSettings)
  // The shifts first, so that one that is added meanwhile never comes without
  // its times.
  const rows = await db
    .select()
    .from(shifts)
    .orderBy(asc(shifts.createdAt), asc(shifts.name))
  const times = await db
    .select()
    .from(shiftTimes)
    .orderBy(desc(shiftTimes.effectiveFrom))
  return {
    shifts: rows.map(({ id, name, active }) => ({
      id,
      name,
      active,
      times: times
        .filter(({ shiftId }) => shiftId === id)
        .map(({ shiftId: _shiftId, startsAt, endsAt, ...entry }) => ({
          ...entry,
          // The database also gives the seconds.
          startsAt: startsAt.slice(0, 5),
          endsAt: endsAt.slice(0, 5),
        })),
    })),
    usualShiftId: office.usualShiftId,
    startsOn: office.attendanceStartsOn,
  }
}

const name = z.string().trim().min(1).max(100)
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const timesFields = {
  startsAt: clock,
  endsAt: clock,
  graceMinutes: z.int().min(0).max(240),
  fullDayHours: z.number().multipleOf(0.5).min(0).max(24),
}

/** Every shift starts and ends on the same day. */
function requireOrder({
  startsAt,
  endsAt,
}: Record<"startsAt" | "endsAt", string>) {
  if (startsAt >= endsAt) throw new Refusal("invalid", ["endsAt"])
}

const logSetting = (
  db: Database,
  actor: Actor,
  action: string,
  details: Record<string, unknown>
) => db.insert(activityLog).values({ actorId: actor.userId, action, details })

export async function addShift(
  db: Database,
  actor: Actor,
  today: string,
  input: unknown
): Promise<{ id: string }> {
  requireHr(actor)
  const shift = parseInput(z.strictObject({ name, ...timesFields }), input)
  requireOrder(shift)

  return explainRefusals(
    db.transaction(async (tx) => {
      const { name, ...times } = shift
      const [{ id }] = await tx
        .insert(shifts)
        .values({ name })
        .returning({ id: shifts.id })
      await tx
        .insert(shiftTimes)
        .values({ shiftId: id, effectiveFrom: today, ...times })
      await logSetting(tx, actor, "shift.added", { id, field: name, times })
      return { id }
    })
  )
}

async function lockShift(db: Database, id: string) {
  const [shift] = await db
    .select()
    .from(shifts)
    .where(eq(shifts.id, id))
    .for("update")
  if (!shift) throw new Refusal("not_found")
  return shift
}

const shiftChange = z.strictObject({ name, active: z.boolean() })

export async function changeShift(
  db: Database,
  actor: Actor,
  id: string,
  input: unknown
): Promise<void> {
  requireHr(actor)
  const changes = parseInput(shiftChange, input)

  await explainRefusals(
    db.transaction(async (tx) => {
      // Taken first, so that this shift can't become the usual one meanwhile.
      const [office] = await tx.select().from(officeSettings).for("update")
      await lockShift(tx, id)
      if (!changes.active && office.usualShiftId === id) {
        throw new Refusal("invalid", ["active"])
      }
      await tx.update(shifts).set(changes).where(eq(shifts.id, id))
      await logSetting(tx, actor, "shift.changed", {
        id,
        field: changes.name,
        changes,
      })
    })
  )
}

const newTimes = z.strictObject({
  effectiveFrom: z.iso.date(),
  ...timesFields,
})

/** Adds dated times. An entry with the same date is corrected instead. */
export async function setShiftTimes(
  db: Database,
  actor: Actor,
  id: string,
  input: unknown
): Promise<void> {
  requireHr(actor)
  const times = parseInput(newTimes, input)
  requireOrder(times)

  await db.transaction(async (tx) => {
    const shift = await lockShift(tx, id)
    await tx
      .insert(shiftTimes)
      .values({ shiftId: id, ...times })
      .onConflictDoUpdate({
        target: [shiftTimes.shiftId, shiftTimes.effectiveFrom],
        set: times,
      })
    await logSetting(tx, actor, "shift.changed", {
      id,
      field: shift.name,
      times,
    })
  })
}

/** Only times that haven't started can be cancelled. The rest is history. */
export async function cancelShiftTimes(
  db: Database,
  actor: Actor,
  today: string,
  id: string,
  date: string
): Promise<void> {
  requireHr(actor)
  await db.transaction(async (tx) => {
    const shift = await lockShift(tx, id)
    const entries = await tx
      .select({ effectiveFrom: shiftTimes.effectiveFrom })
      .from(shiftTimes)
      .where(eq(shiftTimes.shiftId, id))
      .orderBy(asc(shiftTimes.effectiveFrom))
    if (!entries.some(({ effectiveFrom }) => effectiveFrom === date)) {
      throw new Refusal("not_found")
    }
    if (date <= today || entries[0].effectiveFrom === date) {
      throw new Refusal("not_allowed")
    }
    await tx
      .delete(shiftTimes)
      .where(
        and(eq(shiftTimes.shiftId, id), eq(shiftTimes.effectiveFrom, date))
      )
    await logSetting(tx, actor, "shift.changed", {
      id,
      field: shift.name,
      cancelled: date,
    })
  })
}

const settingsChange = z.strictObject({
  usualShiftId: z.uuid(),
  startsOn: z.iso.date(),
})

export async function changeAttendanceSettings(
  db: Database,
  actor: Actor,
  input: unknown
): Promise<void> {
  requireHr(actor)
  const { usualShiftId, startsOn } = parseInput(settingsChange, input)

  await db.transaction(async (tx) => {
    await tx.select().from(officeSettings).for("update")
    await requireActiveShift(tx, usualShiftId, "usualShiftId")
    await tx
      .update(officeSettings)
      .set({ usualShiftId, attendanceStartsOn: startsOn })
      .where(eq(officeSettings.id, true))
    await logSetting(tx, actor, "attendance_settings.changed", {
      usualShiftId,
      startsOn,
    })
  })
}

async function requireActiveShift(db: Database, id: string, field: string) {
  const [shift] = await db
    .select({ active: shifts.active })
    .from(shifts)
    .where(eq(shifts.id, id))
  if (!shift?.active) throw new Refusal("invalid", [field])
}

export async function getAttendanceSetup(
  db: Database,
  employeeId: string
): Promise<AttendanceSetup> {
  const [device] = await db
    .select({ deviceNumber: deviceNumbers.deviceNumber })
    .from(deviceNumbers)
    .where(eq(deviceNumbers.employeeId, employeeId))
  const [usual] = await db
    .select({ name: shifts.name })
    .from(officeSettings)
    .innerJoin(shifts, eq(shifts.id, officeSettings.usualShiftId))
  return {
    deviceNumber: device?.deviceNumber ?? null,
    shifts: await db
      .select({
        effectiveFrom: employeeShifts.effectiveFrom,
        shiftId: employeeShifts.shiftId,
        name: shifts.name,
      })
      .from(employeeShifts)
      .innerJoin(shifts, eq(shifts.id, employeeShifts.shiftId))
      .where(eq(employeeShifts.employeeId, employeeId))
      .orderBy(desc(employeeShifts.effectiveFrom)),
    usualShift: usual.name,
    deviceUse: await db
      .select({
        effectiveFrom: deviceUse.effectiveFrom,
        usesDevice: deviceUse.usesDevice,
      })
      .from(deviceUse)
      .where(eq(deviceUse.employeeId, employeeId))
      .orderBy(desc(deviceUse.effectiveFrom)),
  }
}

const setupChange = z.strictObject({
  deviceNumber: z
    .string()
    .trim()
    .regex(/^[0-9A-Za-z]{0,24}$/)
    .nullable()
    .transform((text) => (text ? plainDeviceNumber(text) : null)),
  /** False when the old number was a mistake, so its punches are not theirs. */
  keepPunches: z.boolean().default(true),
  /** Left out when the shift stays the same. */
  shift: z
    .strictObject({ id: z.uuid(), effectiveFrom: z.iso.date() })
    .optional(),
  /** Left out when this stays the same. */
  deviceUse: z
    .strictObject({ usesDevice: z.boolean(), effectiveFrom: z.iso.date() })
    .optional(),
})

export async function saveAttendanceSetup(
  context: Context,
  input: unknown
): Promise<void> {
  await explainRefusals(
    context.db.transaction(async (tx) => {
      const employee = await openRecord(tx, context, ["hrOnly"])
      const {
        deviceNumber,
        keepPunches,
        shift,
        deviceUse: use,
      } = parseInput(setupChange, input)
      const employeeId = employee.id
      const current = await getAttendanceSetup(tx, employeeId)
      const fields: string[] = []

      if (deviceNumber !== current.deviceNumber) {
        fields.push("deviceNumber")
        await tx
          .delete(deviceNumbers)
          .where(eq(deviceNumbers.employeeId, employeeId))
        if (deviceNumber !== null) {
          await tx.insert(deviceNumbers).values({ employeeId, deviceNumber })
        }
        if (current.deviceNumber !== null && !keepPunches) {
          await releasePunches(tx, employeeId, current.deviceNumber)
        }
        if (deviceNumber !== null) {
          await claimPunches(tx, employee, deviceNumber)
        }
      }
      if (shift) {
        const { id: shiftId, effectiveFrom } = shift
        if (effectiveFrom < employee.joiningDate) {
          throw new Refusal("date_conflict", ["effectiveFrom"])
        }
        await requireActiveShift(tx, shiftId, "shift")
        if (entryOn(current.shifts, effectiveFrom)?.shiftId !== shiftId) {
          fields.push("shift")
          await tx
            .insert(employeeShifts)
            .values({ employeeId, effectiveFrom, shiftId })
            .onConflictDoUpdate({
              target: [employeeShifts.employeeId, employeeShifts.effectiveFrom],
              set: { shiftId },
            })
        }
      }
      if (use) {
        const { usesDevice, effectiveFrom } = use
        if (effectiveFrom < employee.joiningDate) {
          throw new Refusal("date_conflict", ["deviceUseFrom"])
        }
        const now = entryOn(current.deviceUse, effectiveFrom)
        const hasLater = current.deviceUse.some(
          (entry) => entry.effectiveFrom > effectiveFrom
        )
        if ((now?.usesDevice ?? true) !== usesDevice || hasLater) {
          fields.push("deviceUse")
          // The choice holds from this day on, so later ones end here.
          await tx
            .delete(deviceUse)
            .where(
              and(
                eq(deviceUse.employeeId, employeeId),
                gt(deviceUse.effectiveFrom, effectiveFrom)
              )
            )
          await tx
            .insert(deviceUse)
            .values({ employeeId, effectiveFrom, usesDevice })
            .onConflictDoUpdate({
              target: [deviceUse.employeeId, deviceUse.effectiveFrom],
              set: { usesDevice },
            })
        }
      }
      if (fields.length > 0) {
        await log(tx, context.actor, employeeId, "attendance.setup_changed", {
          fields,
        })
      }
    })
  )
}
