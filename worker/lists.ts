import { asc, eq, sql } from "drizzle-orm"
import { z } from "zod"

import {
  activityLog,
  departments,
  designations,
  equipmentTypes,
  locations,
} from "../db/schema"
import { managesEquipment } from "../shared/access"
import { listNames, type ListName, type Lists } from "../shared/lists"
import {
  requireHr,
  requireHrOrAdmin,
  requireManagesEquipment,
  type Actor,
} from "./actor"
import type { Database } from "./database"
import { explainRefusals, parseInput } from "./input"
import { Refusal } from "./refusal"

const tables = {
  departments,
  designations,
  locations,
  equipmentTypes,
} satisfies Record<ListName, unknown>

const name = z.string().trim().min(1).max(100)
const newEntry = z.strictObject({ name })
const entryChange = z.strictObject({
  name: name.optional(),
  active: z.boolean().optional(),
})

/** HR changes every list, and IT only the types of equipment. */
function requireMayChange(actor: Actor, list: string) {
  if (list === "equipmentTypes") requireManagesEquipment(actor)
  else requireHr(actor)
}

function tableFor(list: string) {
  const known = listNames.find((name) => name === list)
  if (!known) throw new Refusal("not_found")
  return tables[known]
}

export async function getLists(db: Database, actor: Actor): Promise<Lists> {
  // Only names. IT needs the types of equipment.
  if (!managesEquipment(actor)) requireHrOrAdmin(actor)

  const entries = (list: ListName) => {
    const table = tables[list]
    return db
      .select({ id: table.id, name: table.name, active: table.active })
      .from(table)
      .orderBy(asc(sql`lower(${table.name})`))
  }
  return {
    departments: await entries("departments"),
    designations: await entries("designations"),
    locations: await entries("locations"),
    equipmentTypes: await entries("equipmentTypes"),
  }
}

export async function addListEntry(
  db: Database,
  actor: Actor,
  list: string,
  input: unknown
): Promise<{ id: string }> {
  requireMayChange(actor, list)
  const table = tableFor(list)
  const values = parseInput(newEntry, input)

  return explainRefusals(
    db.transaction(async (tx) => {
      const [entry] = await tx
        .insert(table)
        .values(values)
        .returning({ id: table.id })
      await tx.insert(activityLog).values({
        actorId: actor.userId,
        action: "list.added",
        details: { list, id: entry.id, ...values },
      })
      return entry
    })
  )
}

/** Renames an entry, or switches it off or on. Records that use it keep it. */
export async function changeListEntry(
  db: Database,
  actor: Actor,
  list: string,
  id: string,
  input: unknown
): Promise<void> {
  requireMayChange(actor, list)
  const table = tableFor(list)
  const entryId = parseInput(z.uuid(), id)
  const changes = parseInput(entryChange, input)
  if (Object.keys(changes).length === 0) throw new Refusal("nothing_changed")

  await explainRefusals(
    db.transaction(async (tx) => {
      const saved = await tx
        .update(table)
        .set(changes)
        .where(eq(table.id, entryId))
        .returning({ id: table.id })
      if (saved.length === 0) throw new Refusal("not_found")
      await tx.insert(activityLog).values({
        actorId: actor.userId,
        action: "list.changed",
        details: { list, id: entryId, ...changes },
      })
    })
  )
}
