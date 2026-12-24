import { eq } from "drizzle-orm"
import { z } from "zod"

import { officialIds } from "../db/schema"
import { canView } from "../shared/access"
import {
  officialIdFields,
  type OfficialIdChanges,
  type OfficialIdField,
} from "../shared/official-ids"
import type { Database } from "./database"
import { log, openRecord, type Context } from "./editing"
import { decrypt, encrypt } from "./encryption"
import { parseInput } from "./input"
import { Refusal } from "./refusal"

type WithKey = Context & { idKey: string | undefined }

const columns = {
  nid: "nidEncrypted",
  passport: "passportEncrypted",
  tin: "tinEncrypted",
} as const satisfies Record<
  OfficialIdField,
  keyof typeof officialIds.$inferSelect
>

const placeOf = (employeeId: string, field: OfficialIdField) =>
  `${employeeId}:${field}`

/** People often type these with spaces or dashes. They are saved without. */
const number = (pattern: RegExp) =>
  z
    .string()
    .max(40)
    .transform((text) => text.replace(/[\s-]/g, "").toUpperCase())
    .pipe(z.string().regex(pattern))
    .nullable()

const officialIdChanges = z
  .strictObject({
    nid: number(/^(\d{10}|\d{13}|\d{17})$/),
    passport: number(/^[A-Z0-9]{6,12}$/),
    tin: number(/^\d{12}$/),
  })
  .partial()

/** Which numbers are saved. The numbers themselves need revealOfficialId. */
export async function savedOfficialIds(
  db: Database,
  employeeId: string
): Promise<Record<OfficialIdField, boolean>> {
  const [row] = await db
    .select()
    .from(officialIds)
    .where(eq(officialIds.employeeId, employeeId))
  const isSaved = (field: OfficialIdField) => row?.[columns[field]] != null
  return {
    nid: isSaved("nid"),
    passport: isSaved("passport"),
    tin: isSaved("tin"),
  }
}

/** Shows one number, and always writes down who looked. */
export async function revealOfficialId(
  context: WithKey,
  input: string
): Promise<{ value: string }> {
  const field = officialIdFields.find((known) => known === input)
  if (!field) throw new Refusal("not_found")

  return context.db.transaction(async (tx) => {
    const employee = await openRecord(tx, context, ["officialIds"], canView)
    const [row] = await tx
      .select()
      .from(officialIds)
      .where(eq(officialIds.employeeId, employee.id))
    const stored = row?.[columns[field]]
    if (!stored) throw new Refusal("not_found")

    const value = await decrypt(
      context.idKey,
      placeOf(employee.id, field),
      stored
    )
    await log(tx, context.actor, employee.id, "official_id.revealed", { field })
    return { value }
  })
}

export async function saveOfficialIds(
  context: WithKey,
  input: unknown
): Promise<void> {
  await context.db.transaction(async (tx) => {
    const employee = await openRecord(tx, context, ["officialIds"])
    const changes: OfficialIdChanges = parseInput(officialIdChanges, input)
    const fields = officialIdFields.filter(
      (field) => changes[field] !== undefined
    )
    if (fields.length === 0) return

    const values: Partial<typeof officialIds.$inferInsert> = {
      updatedAt: new Date(),
    }
    for (const field of fields) {
      const text = changes[field]
      values[columns[field]] = text
        ? await encrypt(context.idKey, placeOf(employee.id, field), text)
        : null
    }
    await tx
      .insert(officialIds)
      .values({ ...values, employeeId: employee.id })
      .onConflictDoUpdate({ target: officialIds.employeeId, set: values })
    await log(tx, context.actor, employee.id, "employee.edited", {
      part: "officialIds",
      fields,
    })
  })
}
