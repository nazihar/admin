import { and, asc, between, desc, eq, isNull, sql, type SQL } from "drizzle-orm"
import { z } from "zod"

import {
  activityLog,
  employees,
  equipment,
  equipmentHolders,
  equipmentRepairs,
  equipmentTypes,
  users,
} from "../db/schema"
import { addDays } from "../shared/leave-days"
import {
  equipmentStates,
  equipmentStatus,
  highestAmount,
  warrantyDays,
  type EndingWarranty,
  type EquipmentDetails,
  type EquipmentSummary,
  type HeldEquipment,
} from "../shared/equipment"
import type { ExportedEquipment } from "../shared/equipment-file"
import {
  requireManagesEquipment,
  requireSeesEquipment,
  type Actor,
} from "./actor"
import { currentStatuses } from "./current"
import type { Database } from "./database"
import { log } from "./editing"
import { findPeople } from "./find-people"
import { explainRefusals, parseInput } from "./input"
import { tell } from "./news"
import { recordPath } from "./record-news"
import { Refusal } from "./refusal"

type Context = { db: Database; actor: Actor; today: string }

const optional = (longest: number) =>
  z
    .string()
    .trim()
    .max(longest)
    .nullable()
    .transform((text) => text || null)

const amount = z.int().min(0).max(highestAmount).nullable()

const newEquipment = z.strictObject({
  name: z.string().trim().min(1).max(150),
  typeId: z.uuid(),
  tag: optional(50),
  serialNumber: optional(100),
  note: optional(1000),
  location: optional(100),
  shared: z.boolean(),
  purchasedOn: z.iso.date().nullable(),
  price: amount,
  supplier: optional(150),
  warrantyEndsOn: z.iso.date().nullable(),
})
const equipmentChange = newEquipment
  .extend({ state: z.enum(equipmentStates) })
  .partial()
const giving = z.strictObject({ person: z.string(), date: z.iso.date() })
const returning = z.strictObject({ date: z.iso.date(), note: optional(1000) })

const repairInput = z.strictObject({
  problem: z.string().trim().min(1).max(500),
  repairer: optional(150),
  startedOn: z.iso.date(),
  endedOn: z.iso.date().nullable(),
  work: optional(1000),
  cost: amount,
})

const person = { code: employees.code, fullName: employees.fullName }

/** Each thing once, with whoever has it now. */
const withHolders = (db: Database) =>
  db
    .select({
      id: equipment.id,
      name: equipment.name,
      typeId: equipment.typeId,
      type: equipmentTypes.name,
      tag: equipment.tag,
      serialNumber: equipment.serialNumber,
      note: equipment.note,
      state: equipment.state,
      shared: equipment.shared,
      location: equipment.location,
      purchasedOn: equipment.purchasedOn,
      price: equipment.price,
      supplier: equipment.supplier,
      warrantyEndsOn: equipment.warrantyEndsOn,
      isInRepair: sql<boolean>`exists (
        select 1 from ${equipmentRepairs}
        where ${equipmentRepairs.equipmentId} = ${equipment.id}
          and ${equipmentRepairs.endedOn} is null
      )`,
      holder: person,
      givenOn: equipmentHolders.givenOn,
    })
    .from(equipment)
    .innerJoin(equipmentTypes, eq(equipmentTypes.id, equipment.typeId))
    .leftJoin(
      equipmentHolders,
      and(
        eq(equipmentHolders.equipmentId, equipment.id),
        isNull(equipmentHolders.returnedOn)
      )
    )
    .leftJoin(employees, eq(employees.id, equipmentHolders.employeeId))

export async function listEquipment({
  db,
  actor,
}: Context): Promise<EquipmentSummary[]> {
  requireSeesEquipment(actor)
  return (await findAll(db)).map(toSummary)
}

const findAll = (db: Database) =>
  withHolders(db).orderBy(
    asc(equipmentTypes.name),
    asc(equipment.name),
    asc(equipment.tag)
  )

type Found = Awaited<ReturnType<typeof findAll>>[number]

const toSummary = (row: Found): EquipmentSummary => ({
  id: row.id,
  name: row.name,
  type: row.type,
  tag: row.tag,
  serialNumber: row.serialNumber,
  status: equipmentStatus(row),
  holder: row.holder,
  location: row.location,
})

/** Everything, with what a file says about it. The caller checks who may know. */
export const findEquipmentToExport = async (
  db: Database
): Promise<ExportedEquipment[]> =>
  (await findAll(db)).map((row) => ({
    ...toSummary(row),
    shared: row.shared,
    givenOn: row.givenOn,
    purchasedOn: row.purchasedOn,
    price: row.price,
    supplier: row.supplier,
    warrantyEndsOn: row.warrantyEndsOn,
    note: row.note,
  }))

export async function getEquipment(
  { db, actor, today }: Context,
  id: string
): Promise<EquipmentDetails> {
  requireSeesEquipment(actor)
  const [row] = await withHolders(db).where(eq(equipment.id, id))
  if (!row) throw new Refusal("not_found")
  const { isInRepair, givenOn: _, ...details } = row
  const jobStatus = currentStatuses(db, today)
  return {
    ...details,
    status: equipmentStatus({ ...row, isInRepair }),
    repairs: await db
      .select({
        id: equipmentRepairs.id,
        problem: equipmentRepairs.problem,
        repairer: equipmentRepairs.repairer,
        startedOn: equipmentRepairs.startedOn,
        endedOn: equipmentRepairs.endedOn,
        work: equipmentRepairs.work,
        cost: equipmentRepairs.cost,
      })
      .from(equipmentRepairs)
      .where(eq(equipmentRepairs.equipmentId, id))
      .orderBy(
        desc(equipmentRepairs.startedOn),
        desc(equipmentRepairs.createdAt)
      ),
    history: await db
      .select({
        id: equipmentHolders.id,
        person,
        hasLeft: sql<boolean>`coalesce(${jobStatus.status} = 'left', false)`,
        givenOn: equipmentHolders.givenOn,
        returnedOn: equipmentHolders.returnedOn,
        note: equipmentHolders.note,
      })
      .from(equipmentHolders)
      .innerJoin(employees, eq(employees.id, equipmentHolders.employeeId))
      .leftJoin(jobStatus, eq(jobStatus.employeeId, employees.id))
      .where(eq(equipmentHolders.equipmentId, id))
      .orderBy(
        desc(equipmentHolders.givenOn),
        desc(equipmentHolders.createdAt)
      ),
  }
}

/** What a person has now. The caller checks who may know. */
export function getHeldEquipment(
  db: Database,
  employeeId: string
): Promise<HeldEquipment[]> {
  return db
    .select({
      id: equipment.id,
      name: equipment.name,
      type: equipmentTypes.name,
      tag: equipment.tag,
      givenOn: equipmentHolders.givenOn,
    })
    .from(equipmentHolders)
    .innerJoin(equipment, eq(equipment.id, equipmentHolders.equipmentId))
    .innerJoin(equipmentTypes, eq(equipmentTypes.id, equipment.typeId))
    .where(
      and(
        eq(equipmentHolders.employeeId, employeeId),
        isNull(equipmentHolders.returnedOn)
      )
    )
    .orderBy(asc(equipmentTypes.name), asc(equipment.name))
}

/** The soonest first. The caller checks who may know. */
export async function findEndingWarranties(
  db: Database,
  today: string,
  where?: SQL
): Promise<EndingWarranty[]> {
  const until = addDays(today, warrantyDays)
  const rows = await db
    .select({
      id: equipment.id,
      name: equipment.name,
      tag: equipment.tag,
      endsOn: sql<string>`${equipment.warrantyEndsOn}`,
    })
    .from(equipment)
    .where(
      and(
        between(equipment.warrantyEndsOn, today, until),
        eq(equipment.state, "in_use"),
        where
      )
    )
    .orderBy(asc(equipment.warrantyEndsOn), asc(equipment.name))
  return rows
}

export async function addEquipment(
  { db, actor }: Context,
  input: unknown
): Promise<string> {
  requireManagesEquipment(actor)
  const values = parseInput(newEquipment, input)
  return explainRefusals(
    db.transaction(async (tx) => {
      const [{ id }] = await tx
        .insert(equipment)
        .values(values)
        .returning({ id: equipment.id })
      await tx.insert(activityLog).values({
        actorId: actor.userId,
        action: "equipment.added",
        details: { id, field: values.name },
      })
      return id
    })
  )
}

/** Locks one thing, so that two people can't give it out at once. */
async function openEquipment(tx: Database, actor: Actor, id: string) {
  requireManagesEquipment(actor)
  const [item] = await tx
    .select()
    .from(equipment)
    .where(eq(equipment.id, id))
    .for("update")
  if (!item) throw new Refusal("not_found")
  const [latest] = await tx
    .select()
    .from(equipmentHolders)
    .where(eq(equipmentHolders.equipmentId, id))
    .orderBy(desc(equipmentHolders.givenOn), desc(equipmentHolders.createdAt))
    .limit(1)
  const [repair] = await tx
    .select({ id: equipmentRepairs.id })
    .from(equipmentRepairs)
    .where(
      and(
        eq(equipmentRepairs.equipmentId, id),
        isNull(equipmentRepairs.endedOn)
      )
    )
  return {
    item,
    isInRepair: repair !== undefined,
    latest,
    holding: latest && latest.returnedOn === null ? latest : undefined,
  }
}

export async function changeEquipment(
  { db, actor, today }: Context,
  id: string,
  input: unknown
): Promise<void> {
  const changes = parseInput(equipmentChange, input)
  if (Object.keys(changes).length === 0) throw new Refusal("nothing_changed")
  await explainRefusals(
    db.transaction(async (tx) => {
      const opened = await openEquipment(tx, actor, id)
      const { item, holding } = opened
      const { state = item.state } = changes
      if (state !== item.state && state !== "in_use") {
        // The repair, or the time that someone has it, has to end first. Only
        // what is lost never comes back.
        if (opened.isInRepair || (holding && state !== "lost")) {
          throw new Refusal("invalid", ["state"])
        }
        if (holding) await loseEquipment(tx, actor, today, item, holding)
      }
      if (changes.shared && !item.shared && holding) {
        throw new Refusal("invalid", ["shared"])
      }
      await tx.update(equipment).set(changes).where(eq(equipment.id, id))
      await tx.insert(activityLog).values({
        actorId: actor.userId,
        action: "equipment.changed",
        details: {
          id,
          field: changes.name ?? item.name,
          changed: Object.keys(changes),
        },
      })
    })
  )
}

/** Whoever had it last stays in its history. */
async function loseEquipment(
  tx: Database,
  actor: Actor,
  today: string,
  item: typeof equipment.$inferSelect,
  holding: typeof equipmentHolders.$inferSelect
) {
  if (holding.employeeId === actor.employeeId) throw new Refusal("not_allowed")
  await tx
    .update(equipmentHolders)
    .set({ returnedOn: today, note: "Lost" })
    .where(eq(equipmentHolders.id, holding.id))
  await log(tx, actor, holding.employeeId, "equipment.lost", {
    id: item.id,
    field: item.name,
    date: today,
  })
  await tellHolder(tx, actor, today, holding.employeeId, {
    text: "recorded equipment in your name as lost",
    item: item.name,
  })
}

async function tellHolder(
  tx: Database,
  actor: Actor,
  today: string,
  employeeId: string,
  { text, item }: { text: string; item: string }
) {
  const [{ code }] = await tx
    .select({ code: employees.code })
    .from(employees)
    .where(eq(employees.id, employeeId))
  await tell(tx, today, eq(users.employeeId, employeeId), {
    kind: "equipment_recorded",
    by: actor.userId,
    text,
    detail: item,
    path: recordPath(code),
    isApart: true,
  })
}

export const giveEquipment = (
  context: Context,
  id: string,
  input: unknown
): Promise<void> => {
  const values = parseInput(giving, input)
  return context.db.transaction(async (tx) => {
    const { employeeId, item } = await giveTo(
      { ...context, db: tx },
      id,
      values
    )
    await tellHolder(tx, context.actor, context.today, employeeId, {
      text: "recorded equipment in your name",
      item,
    })
  })
}

/** Inside the caller's transaction, which also tells the person. */
export async function giveTo(
  { db: tx, actor, today }: Context,
  id: string,
  { person: code, date }: z.output<typeof giving>
): Promise<{ employeeId: string; item: string }> {
  const { item, latest, holding, isInRepair } = await openEquipment(
    tx,
    actor,
    id
  )
  if (holding || isInRepair || item.shared || item.state !== "in_use") {
    throw new Refusal("already_decided")
  }
  if (date > today || (latest?.returnedOn && date < latest.returnedOn)) {
    throw new Refusal("invalid", ["date"])
  }
  const [employeeId] = await findPeople(tx, [code], today, "person")
  // As on the rest of the record, nobody changes their own.
  if (employeeId === actor.employeeId) throw new Refusal("not_allowed")
  await tx
    .insert(equipmentHolders)
    .values({ equipmentId: id, employeeId, givenOn: date })
  await log(tx, actor, employeeId, "equipment.given", {
    id,
    field: item.name,
    date,
  })
  return { employeeId, item: item.name }
}

export async function takeEquipmentBack(
  { db, actor, today }: Context,
  id: string,
  input: unknown
): Promise<void> {
  const { date, note } = parseInput(returning, input)
  await db.transaction(async (tx) => {
    const { item, holding } = await openEquipment(tx, actor, id)
    if (!holding) throw new Refusal("already_decided")
    if (holding.employeeId === actor.employeeId) {
      throw new Refusal("not_allowed")
    }
    if (date > today || date < holding.givenOn) {
      throw new Refusal("invalid", ["date"])
    }
    await tx
      .update(equipmentHolders)
      .set({ returnedOn: date, note })
      .where(eq(equipmentHolders.id, holding.id))
    await log(tx, actor, holding.employeeId, "equipment.returned", {
      id,
      field: item.name,
      date,
    })
    await tellHolder(tx, actor, today, holding.employeeId, {
      text: "recorded that you returned equipment",
      item: item.name,
    })
  })
}

/** Without a repair's ID, it adds one. Only one can go on at a time. */
export async function saveRepair(
  { db, actor, today }: Context,
  id: string,
  repairId: string | null,
  input: unknown
): Promise<void> {
  const values = parseInput(repairInput, input)
  const { startedOn, endedOn } = values
  if (startedOn > today) throw new Refusal("invalid", ["startedOn"])
  if (endedOn && (endedOn > today || endedOn < startedOn)) {
    throw new Refusal("invalid", ["endedOn"])
  }
  await explainRefusals(
    db.transaction(async (tx) => {
      const { item } = await openEquipment(tx, actor, id)
      // An old repair can still be written down.
      if (!endedOn && item.state !== "in_use") {
        throw new Refusal("invalid", ["endedOn"])
      }
      const saved = repairId
        ? await tx
            .update(equipmentRepairs)
            .set(values)
            .where(
              and(
                eq(equipmentRepairs.id, repairId),
                eq(equipmentRepairs.equipmentId, id)
              )
            )
            .returning({ id: equipmentRepairs.id })
        : await tx
            .insert(equipmentRepairs)
            .values({ ...values, equipmentId: id })
            .returning({ id: equipmentRepairs.id })
      if (saved.length === 0) throw new Refusal("not_found")
      await tx.insert(activityLog).values({
        actorId: actor.userId,
        action: repairId ? "repair.changed" : "repair.added",
        details: { id, repairId: saved[0].id, field: item.name },
      })
    })
  )
}
