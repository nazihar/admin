import { and, asc, eq, isNotNull, or, sql } from "drizzle-orm"
import { z } from "zod"

import { activityLog, customFields, customValues } from "../db/schema"
import type { Relation } from "../shared/access"
import {
  customFieldKinds,
  type CustomAnswer,
  type CustomField,
} from "../shared/custom-fields"
import { requireHr, type Actor } from "./actor"
import type { Database } from "./database"
import { log, openRecord, type Context } from "./editing"
import { explainRefusals, parseInput } from "./input"
import { Refusal } from "./refusal"

const choices = z
  .array(z.string().trim().min(1).max(100))
  .max(50)
  .transform((list) => [...new Set(list)])

const newField = z
  .strictObject({
    name: z.string().trim().min(1).max(100),
    kind: z.enum(customFieldKinds),
    choices,
    employeeCanSee: z.boolean(),
  })
  .refine(({ kind, choices }) => (kind === "choice") === choices.length > 0, {
    path: ["choices"],
  })

const fieldChange = z
  .strictObject({
    name: z.string().trim().min(1).max(100),
    choices,
    employeeCanSee: z.boolean(),
    active: z.boolean(),
  })
  .partial()

export async function listCustomFields(
  db: Database,
  actor: Actor
): Promise<CustomField[]> {
  requireHr(actor)
  return db
    .select({
      id: customFields.id,
      name: customFields.name,
      kind: customFields.kind,
      choices: customFields.choices,
      employeeCanSee: customFields.employeeCanSee,
      active: customFields.active,
    })
    .from(customFields)
    .orderBy(asc(customFields.createdAt))
}

export async function addCustomField(
  db: Database,
  actor: Actor,
  input: unknown
): Promise<void> {
  requireHr(actor)
  const field = parseInput(newField, input)

  await explainRefusals(
    db.transaction(async (tx) => {
      const [{ id }] = await tx
        .insert(customFields)
        .values(field)
        .returning({ id: customFields.id })
      await tx.insert(activityLog).values({
        actorId: actor.userId,
        action: "custom_field.added",
        details: { id, field: field.name },
      })
    })
  )
}

export async function changeCustomField(
  db: Database,
  actor: Actor,
  id: string,
  input: unknown
): Promise<void> {
  requireHr(actor)
  const changes = parseInput(fieldChange, input)
  if (Object.keys(changes).length === 0) throw new Refusal("nothing_changed")

  await explainRefusals(
    db.transaction(async (tx) => {
      const [field] = await tx
        .select()
        .from(customFields)
        .where(eq(customFields.id, id))
        .for("update")
      if (!field) throw new Refusal("not_found")
      if (
        changes.choices &&
        (field.kind === "choice") !== changes.choices.length > 0
      ) {
        throw new Refusal("invalid", ["choices"])
      }

      await tx.update(customFields).set(changes).where(eq(customFields.id, id))
      await tx.insert(activityLog).values({
        actorId: actor.userId,
        action: "custom_field.changed",
        details: { id, field: changes.name ?? field.name, changes },
      })
    })
  )
}

/**
 * HR sees every field in use, and a switched-off one that has an answer. The
 * employee sees their own answers, only in fields that HR has opened to them.
 */
export async function getCustomAnswers(
  db: Database,
  employeeId: string,
  relation: Relation
): Promise<CustomAnswer[] | undefined> {
  if (relation !== "hr" && relation !== "self") return undefined

  return db
    .select({
      id: customFields.id,
      name: customFields.name,
      kind: customFields.kind,
      choices: customFields.choices,
      value: customValues.value,
    })
    .from(customFields)
    .leftJoin(
      customValues,
      and(
        eq(customValues.fieldId, customFields.id),
        eq(customValues.employeeId, employeeId)
      )
    )
    .where(
      relation === "hr"
        ? or(customFields.active, isNotNull(customValues.value))
        : and(customFields.active, customFields.employeeCanSee)
    )
    .orderBy(asc(customFields.createdAt))
}

const answers = z.record(z.uuid(), z.string().trim().max(500).nullable())

/** Saves only the answers that were sent. An empty one is removed. */
export async function saveCustomAnswers(
  context: Context,
  input: unknown
): Promise<void> {
  await context.db.transaction(async (tx) => {
    // Only HR may change these, like the rest of HR's own section.
    const employee = await openRecord(tx, context, ["hrOnly"])
    const sent = Object.entries(parseInput(answers, input))
    const saved = (await getCustomAnswers(tx, employee.id, "hr")) ?? []

    const changed = sent.flatMap(([id, text]) => {
      const field = saved.find((known) => known.id === id)
      if (!field) throw new Refusal("not_found")
      const value = text || null
      return value === field.value ? [] : [{ field, value }]
    })
    const wrong = changed.filter(
      ({ field, value }) => value !== null && !isValidAnswer(field, value)
    )
    if (wrong.length > 0) {
      throw new Refusal(
        "invalid",
        wrong.map(({ field }) => field.id)
      )
    }
    if (changed.length === 0) return

    for (const { field, value } of changed) {
      if (value === null) {
        await tx
          .delete(customValues)
          .where(
            and(
              eq(customValues.employeeId, employee.id),
              eq(customValues.fieldId, field.id)
            )
          )
      } else {
        await tx
          .insert(customValues)
          .values({ employeeId: employee.id, fieldId: field.id, value })
          .onConflictDoUpdate({
            target: [customValues.employeeId, customValues.fieldId],
            set: { value, updatedAt: sql`now()` },
          })
      }
    }
    await log(tx, context.actor, employee.id, "employee.edited", {
      part: "customFields",
      fields: changed.map(({ field }) => field.name),
    })
  })
}

export function isValidAnswer(
  { kind, choices }: Pick<CustomField, "kind" | "choices">,
  value: string
): boolean {
  if (kind === "date") return z.iso.date().safeParse(value).success
  return kind === "choice" ? choices.includes(value) : true
}
