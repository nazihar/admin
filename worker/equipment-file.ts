import { and, eq, inArray, ne, sql } from "drizzle-orm"
import { z } from "zod"

import {
  activityLog,
  employees,
  equipment,
  equipmentHolders,
  equipmentTypes,
  users,
} from "../db/schema"
import {
  importedEquipment,
  type EquipmentImportResult,
  type ExportedEquipment,
  type ImportedEquipment,
} from "../shared/equipment-file"
import { mostImported, type ImportProblem } from "../shared/import-result"
import {
  requireManagesEquipment,
  requireSeesEquipment,
  type Actor,
} from "./actor"
import { currentStatuses } from "./current"
import type { Database } from "./database"
import { findEquipmentToExport } from "./equipment"
import { explainRefusals, parseInput } from "./input"
import { tell } from "./news"
import { recordPath } from "./record-news"

type Context = { db: Database; actor: Actor; today: string }

const exportInput = z.strictObject({
  /** What the filters leave, or null for everything. */
  ids: z.array(z.uuid()).max(10_000).nullable(),
})

/** With prices, for everyone who sees them on the screen. It is logged. */
export async function exportEquipment(
  { db, actor }: Context,
  input: unknown
): Promise<ExportedEquipment[]> {
  requireSeesEquipment(actor)
  const { ids } = parseInput(exportInput, input)
  const wanted = ids && new Set(ids)
  const things = (await findEquipmentToExport(db)).filter(
    ({ id }) => !wanted || wanted.has(id)
  )
  await db.insert(activityLog).values({
    actorId: actor.userId,
    action: "equipment.exported",
    details: { count: things.length },
  })
  return things
}

const importInput = z.strictObject({
  equipment: z.array(z.unknown()).min(1).max(mostImported),
  /** False only checks the list and saves nothing. */
  save: z.boolean(),
})

/** Names, stickers and serial numbers that differ only in capitals are one. */
const plain = (text: string) => text.trim().toLowerCase()

type Row = { row: number; thing: ImportedEquipment }
type Holder = { id: string; code: string }

/** Checks everything in the list, then adds all of it or nothing. */
export async function importEquipment(
  { db, actor, today }: Context,
  input: unknown
): Promise<EquipmentImportResult> {
  requireManagesEquipment(actor)
  const { equipment: sent, save } = parseInput(importInput, input)

  const { rows, problems } = readRows(sent, today)
  problems.push(...(await findUsedNumbers(db, rows)))
  const holders = await findHolders(db, today, rows)
  for (const { row, thing } of rows) {
    if (thing.holderNumber === null) continue
    const holder = holders.get(thing.holderNumber)
    // As on the rest of the record, nobody changes their own.
    if (!holder || holder.id === actor.employeeId) {
      const code = holder ? "own" : "unknown"
      problems.push({ row, field: "holderNumber", code })
    }
  }
  problems.sort((one, other) => one.row - other.row)

  const types = await db.select().from(equipmentTypes)
  const known = new Map(types.map(({ id, name }) => [plain(name), id]))
  const missing = new Map<string, string>()
  for (const { thing } of rows) {
    const name = plain(thing.type)
    if (!known.has(name) && !missing.has(name)) missing.set(name, thing.type)
  }
  const newTypes = [...missing.values()].sort()

  const added = save && problems.length === 0
  if (added) {
    await explainRefusals(
      db.transaction(async (tx) => {
        if (newTypes.length > 0) {
          const entries = await tx
            .insert(equipmentTypes)
            .values(newTypes.map((name) => ({ name })))
            .returning({ id: equipmentTypes.id, name: equipmentTypes.name })
          for (const { id, name } of entries) known.set(plain(name), id)
          await tx.insert(activityLog).values(
            entries.map((entry) => ({
              actorId: actor.userId,
              action: "list.added",
              details: { list: "equipmentTypes", ...entry },
            }))
          )
        }
        const things = rows.map(({ thing }) => ({
          ...thing,
          id: crypto.randomUUID(),
          typeId: known.get(plain(thing.type))!,
        }))
        await addThings(tx, actor, things)
        await giveThings({ db: tx, actor, today }, things, holders)
      })
    )
  }
  return { problems, newTypes, added }
}

function readRows(sent: unknown[], today: string) {
  const rows: Row[] = []
  const problems: ImportProblem[] = []
  sent.forEach((value, row) => {
    const parsed = importedEquipment.safeParse(value)
    if (parsed.success) {
      rows.push({ row, thing: parsed.data })
      const { givenOn } = parsed.data
      if (givenOn && givenOn > today) {
        problems.push({ row, field: "givenOn", code: "invalid" })
      }
      return
    }
    const fields = parsed.error.issues.map(({ path }) => String(path[0]))
    for (const field of new Set(fields)) {
      problems.push({ row, field, code: "invalid" })
    }
  })
  return { rows, problems }
}

/**
 * A sticker or serial number is there once, in the file and in the list. So
 * the same file can't be imported twice.
 */
async function findUsedNumbers(
  db: Database,
  rows: Row[]
): Promise<ImportProblem[]> {
  const problems: ImportProblem[] = []
  for (const field of ["tag", "serialNumber"] as const) {
    const numbered = rows.flatMap(({ row, thing }) => {
      const number = thing[field]
      return number ? [{ row, number: plain(number) }] : []
    })
    if (numbered.length === 0) continue
    const column = sql<string>`lower(${equipment[field]})`
    const used = new Set(
      (
        await db
          .select({ number: column })
          .from(equipment)
          .where(
            inArray(
              column,
              numbered.map(({ number }) => number)
            )
          )
      ).map(({ number }) => number)
    )
    const seen = new Set<string>()
    for (const { row, number } of numbered) {
      if (used.has(number)) problems.push({ row, field, code: "taken" })
      else if (seen.has(number)) problems.push({ row, field, code: "repeated" })
      seen.add(number)
    }
  }
  return problems
}

/** Those who work here, by their employee number. */
async function findHolders(
  db: Database,
  today: string,
  rows: Row[]
): Promise<Map<number, Holder>> {
  const numbers = new Set(rows.flatMap(({ thing }) => thing.holderNumber ?? []))
  if (numbers.size === 0) return new Map()
  const statuses = currentStatuses(db, today)
  const people = await db
    .select({
      id: employees.id,
      number: employees.number,
      code: employees.code,
    })
    .from(employees)
    .innerJoin(statuses, eq(statuses.employeeId, employees.id))
    .where(
      and(inArray(employees.number, [...numbers]), ne(statuses.status, "left"))
    )
  return new Map(people.map(({ number, ...person }) => [number, person]))
}

type Thing = ImportedEquipment & { id: string; typeId: string }

async function addThings(tx: Database, actor: Actor, things: Thing[]) {
  await tx.insert(equipment).values(
    things.map((thing) => ({
      id: thing.id,
      typeId: thing.typeId,
      name: thing.name,
      tag: thing.tag,
      serialNumber: thing.serialNumber,
      location: thing.location,
      shared: thing.shared === "yes",
      purchasedOn: thing.purchasedOn,
      price: thing.price,
      supplier: thing.supplier,
      warrantyEndsOn: thing.warrantyEndsOn,
      note: thing.note,
    }))
  )
  await tx.insert(activityLog).values(
    things.map(({ id, name }) => ({
      actorId: actor.userId,
      action: "equipment.added",
      details: { id, field: name, from: "import" },
    }))
  )
}

/** Each person hears about it once, however many things they have. */
async function giveThings(
  { db: tx, actor, today }: Context,
  things: Thing[],
  holders: Map<number, Holder>
) {
  const given = things.flatMap((thing) => {
    const holder = thing.holderNumber && holders.get(thing.holderNumber)
    return holder ? [{ ...thing, holder, date: thing.givenOn ?? today }] : []
  })
  if (given.length === 0) return
  await tx.insert(equipmentHolders).values(
    given.map(({ id, holder, date }) => ({
      equipmentId: id,
      employeeId: holder.id,
      givenOn: date,
    }))
  )
  await tx.insert(activityLog).values(
    given.map(({ id, name, holder, date }) => ({
      actorId: actor.userId,
      action: "equipment.given",
      employeeId: holder.id,
      details: { id, field: name, date },
    }))
  )
  for (const person of new Set(given.map(({ holder }) => holder))) {
    await tell(tx, today, eq(users.employeeId, person.id), {
      kind: "equipment_recorded",
      by: actor.userId,
      text: "recorded equipment in your name",
      detail: given
        .filter(({ holder }) => holder === person)
        .map(({ name }) => name)
        .join(", "),
      path: recordPath(person.code),
      isApart: true,
    })
  }
}
