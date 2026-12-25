import { and, asc, desc, eq, ne } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { z } from "zod"

import {
  activityLog,
  departments,
  designations,
  employees,
  employmentTerms,
  letters,
  letterTemplates,
  locations,
  personalContacts,
  statusHistory,
  users,
} from "../db/schema"
import { formatDate } from "../shared/format-date"
import { addDays } from "../shared/leave-days"
import {
  fillIn,
  openBlanks,
  privateLetterField,
  type LetterDetails,
  type LetterField,
  type LetterSummary,
  type LetterTemplate,
  type LetterText,
} from "../shared/letters"
import { requireHr, requireHrOrAdmin, type Actor } from "./actor"
import { currentJobs } from "./current"
import type { Database } from "./database"
import { log, openRecord, type Context } from "./editing"
import { isHrPerson } from "./has-role"
import { explainRefusals, parseInput } from "./input"
import { Refusal } from "./refusal"
import { userName } from "./user-name"

const body = z.string().trim().min(1).max(20_000)
const newTemplate = z.strictObject({
  name: z.string().trim().min(1).max(150),
  body,
})
const templateChange = newTemplate.extend({ active: z.boolean() }).partial()
const newLetter = z.strictObject({
  title: z.string().trim().min(1).max(150),
  body,
})

export async function listLetterTemplates(
  db: Database,
  actor: Actor
): Promise<LetterTemplate[]> {
  requireHrOrAdmin(actor)
  return db
    .select({
      id: letterTemplates.id,
      name: letterTemplates.name,
      body: letterTemplates.body,
      active: letterTemplates.active,
    })
    .from(letterTemplates)
    .orderBy(asc(letterTemplates.name))
}

export async function addLetterTemplate(
  db: Database,
  actor: Actor,
  input: unknown
): Promise<void> {
  requireHr(actor)
  const template = parseInput(newTemplate, input)
  await explainRefusals(
    db.transaction(async (tx) => {
      const [{ id }] = await tx
        .insert(letterTemplates)
        .values(template)
        .returning({ id: letterTemplates.id })
      await tx.insert(activityLog).values({
        actorId: actor.userId,
        action: "letter_template.added",
        details: { id, field: template.name },
      })
    })
  )
}

/** Letters that were already written keep their own text. */
export async function changeLetterTemplate(
  db: Database,
  actor: Actor,
  id: string,
  input: unknown
): Promise<void> {
  requireHr(actor)
  const changes = parseInput(templateChange, input)
  if (Object.keys(changes).length === 0) throw new Refusal("nothing_changed")
  await explainRefusals(
    db.transaction(async (tx) => {
      const [template] = await tx
        .update(letterTemplates)
        .set(changes)
        .where(eq(letterTemplates.id, id))
        .returning({ name: letterTemplates.name })
      if (!template) throw new Refusal("not_found")
      await tx.insert(activityLog).values({
        actorId: actor.userId,
        action: "letter_template.changed",
        details: {
          id,
          field: template.name,
          changed: Object.keys(changes),
        },
      })
    })
  )
}

/** Fills in a template for one person. HR checks it before it is saved. */
export async function draftLetter(
  context: Context,
  input: unknown
): Promise<LetterText> {
  return context.db.transaction(async (tx) => {
    const { id } = await openRecord(tx, context, ["hrOnly"])
    const { templateId } = parseInput(
      z.strictObject({ templateId: z.uuid() }),
      input
    )
    const [template] = await tx
      .select()
      .from(letterTemplates)
      .where(
        and(
          eq(letterTemplates.id, templateId),
          eq(letterTemplates.active, true)
        )
      )
    if (!template) throw new Refusal("invalid", ["templateId"])

    const values = await valuesFor(tx, id, context.today)
    if (openBlanks(template.body).includes(`[${privateLetterField}]`)) {
      const [contact] = await tx
        .select({ presentAddress: personalContacts.presentAddress })
        .from(personalContacts)
        .where(eq(personalContacts.employeeId, id))
      values[privateLetterField] = contact?.presentAddress ?? null
      await log(tx, context.actor, id, "employee.viewed", {
        sections: ["personalContact"],
      })
    }
    return { title: template.name, body: fillIn(template.body, values) }
  })
}

async function valuesFor(
  db: Database,
  employeeId: string,
  today: string
): Promise<Partial<Record<LetterField, string | null>>> {
  const jobs = currentJobs(db, today)
  const manager = alias(employees, "manager")
  const [row] = await db
    .select({
      code: employees.code,
      fullName: employees.fullName,
      joiningDate: employees.joiningDate,
      designation: designations.name,
      department: departments.name,
      location: locations.name,
      manager: manager.fullName,
      probationEnd: employmentTerms.probationEnd,
    })
    .from(employees)
    .leftJoin(jobs, eq(jobs.employeeId, employees.id))
    .leftJoin(designations, eq(designations.id, jobs.designationId))
    .leftJoin(departments, eq(departments.id, jobs.departmentId))
    .leftJoin(locations, eq(locations.id, jobs.locationId))
    .leftJoin(manager, eq(manager.id, jobs.managerId))
    .leftJoin(employmentTerms, eq(employmentTerms.employeeId, employees.id))
    .where(eq(employees.id, employeeId))
  // Someone who came back isn't leaving, so only the latest status counts.
  const [latest] = await db
    .select()
    .from(statusHistory)
    .where(eq(statusHistory.employeeId, employeeId))
    .orderBy(desc(statusHistory.effectiveFrom))
    .limit(1)

  return {
    Today: formatDate(today),
    "Full name": row.fullName,
    "Employee ID": row.code,
    Designation: row.designation,
    Department: row.department,
    "Work location": row.location,
    Manager: row.manager,
    "Joining date": formatDate(row.joiningDate),
    "Probation ends": row.probationEnd && formatDate(row.probationEnd),
    // The status "Left" starts on the day after the last one.
    "Last day":
      latest?.status === "left"
        ? formatDate(addDays(latest.effectiveFrom, -1))
        : null,
  }
}

export async function addLetter(
  context: Context,
  input: unknown
): Promise<string> {
  return context.db.transaction(async (tx) => {
    const { id: employeeId } = await openRecord(tx, context, ["hrOnly"])
    const letter = parseInput(newLetter, input)
    const [{ id }] = await tx
      .insert(letters)
      .values({ ...letter, employeeId, writtenBy: context.actor.userId })
      .returning({ id: letters.id })
    await log(tx, context.actor, employeeId, "letter.added", { letterId: id })
    return id
  })
}

/** For a record that the caller has already checked. */
export async function getLetters(
  db: Database,
  employeeId: string
): Promise<LetterSummary[]> {
  const rows = await db
    .select({
      id: letters.id,
      title: letters.title,
      createdAt: letters.createdAt,
    })
    .from(letters)
    .where(eq(letters.employeeId, employeeId))
    .orderBy(desc(letters.createdAt))
  return rows.map(({ createdAt, ...letter }) => ({
    ...letter,
    writtenAt: createdAt.toISOString(),
  }))
}

/** Nobody opens letters about themselves here. An admin opens HR's only. */
function mayOpen(db: Database, actor: Actor, id: string) {
  requireHrOrAdmin(actor)
  return and(
    eq(letters.id, id),
    actor.employeeId ? ne(letters.employeeId, actor.employeeId) : undefined,
    actor.roles.includes("hr") ? undefined : isHrPerson(db, letters.employeeId)
  )
}

export async function getLetter(
  { db, actor }: Pick<Context, "db" | "actor">,
  id: string
): Promise<LetterDetails> {
  const writer = alias(employees, "writer")
  const [row] = await db
    .select({
      id: letters.id,
      title: letters.title,
      body: letters.body,
      employee: { code: employees.code, fullName: employees.fullName },
      createdAt: letters.createdAt,
      writtenBy: userName(writer),
      employeeId: letters.employeeId,
    })
    .from(letters)
    .innerJoin(employees, eq(employees.id, letters.employeeId))
    .innerJoin(users, eq(users.id, letters.writtenBy))
    .leftJoin(writer, eq(writer.id, users.employeeId))
    .where(mayOpen(db, actor, id))
  if (!row) throw new Refusal("not_found")

  const { createdAt, employeeId, ...letter } = row
  await log(db, actor, employeeId, "letter.viewed", { letterId: id })
  return {
    ...letter,
    writtenAt: createdAt.toISOString(),
  }
}

export async function removeLetter(
  { db, actor }: Pick<Context, "db" | "actor">,
  id: string
): Promise<void> {
  await db.transaction(async (tx) => {
    const [letter] = await tx
      .delete(letters)
      .where(mayOpen(tx, actor, id))
      .returning({ employeeId: letters.employeeId })
    if (!letter) throw new Refusal("not_found")
    await log(tx, actor, letter.employeeId, "letter.removed", { letterId: id })
  })
}
