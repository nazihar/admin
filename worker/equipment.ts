import { and, asc, desc, eq, isNull, sql } from "drizzle-orm"
import { z } from "zod"

import {
  activityLog,
  employees,
  equipment,
  equipmentHolders,
  equipmentTypes,
} from "../db/schema"
import {
  equipmentStatus,
  type EquipmentDetails,
  type EquipmentSummary,
  type HeldEquipment,
} from "../shared/equipment"
import {
  requireManagesEquipment,
  requireSeesEquipment,
  type Actor,
} from "./actor"
import { currentStatuses } from "./current"
import type { Database } from "./database"
import { log } from "./editing"
import { explainRefusals, parseInput } from "./input"
import { Refusal } from "./refusal"
import { findPerson } from "./usual-tasks"

type Context = { db: Database; actor: Actor; today: string }

const optional = (longest: number) =>
  z
    .string()
    .trim()
    .max(longest)
    .nullable()
    .transform((text) => text || null)

const newEquipment = z.strictObject({
  name: z.string().trim().min(1).max(150),
  typeId: z.uuid(),
  tag: optional(50),
  serialNumber: optional(100),
  note: optional(1000),
})
const equipmentChange = newEquipment.extend({ active: z.boolean() }).partial()
const giving = z.strictObject({ person: z.string(), date: z.iso.date() })
const returning = z.strictObject({ date: z.iso.date(), note: optional(1000) })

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
      active: equipment.active,
      holder: person,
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
  const rows = await withHolders(db).orderBy(
    asc(equipmentTypes.name),
    asc(equipment.name),
    asc(equipment.tag)
  )
  return rows.map(({ id, name, type, tag, serialNumber, active, holder }) => ({
    id,
    name,
    type,
    tag,
    serialNumber,
    status: equipmentStatus(active, holder),
    holder,
  }))
}

export async function getEquipment(
  { db, actor, today }: Context,
  id: string
): Promise<EquipmentDetails> {
  requireSeesEquipment(actor)
  const [row] = await withHolders(db).where(eq(equipment.id, id))
  if (!row) throw new Refusal("not_found")
  const { active, ...details } = row
  const jobStatus = currentStatuses(db, today)
  return {
    ...details,
    status: equipmentStatus(active, row.holder),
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
  return {
    item,
    latest,
    holding: latest && latest.returnedOn === null ? latest : undefined,
  }
}

export async function changeEquipment(
  { db, actor }: Context,
  id: string,
  input: unknown
): Promise<void> {
  const changes = parseInput(equipmentChange, input)
  if (Object.keys(changes).length === 0) throw new Refusal("nothing_changed")
  await explainRefusals(
    db.transaction(async (tx) => {
      const { item, holding } = await openEquipment(tx, actor, id)
      // It has to come back first.
      if (changes.active === false && holding) {
        throw new Refusal("invalid", ["active"])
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

export async function giveEquipment(
  { db, actor, today }: Context,
  id: string,
  input: unknown
): Promise<void> {
  const { person: code, date } = parseInput(giving, input)
  await db.transaction(async (tx) => {
    const { item, latest, holding } = await openEquipment(tx, actor, id)
    if (holding || !item.active) throw new Refusal("already_decided")
    if (date > today || (latest?.returnedOn && date < latest.returnedOn)) {
      throw new Refusal("invalid", ["date"])
    }
    const employeeId = await findPerson(tx, code, today)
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
  })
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
  })
}
