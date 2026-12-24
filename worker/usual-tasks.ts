import { and, asc, eq, ne } from "drizzle-orm"
import { z } from "zod"

import { activityLog, employees, usualTasks } from "../db/schema"
import {
  checklistKinds,
  mostDaysApart,
  taskDoers,
  type UsualTask,
} from "../shared/checklists"
import { requireHr, type Actor } from "./actor"
import { currentStatuses } from "./current"
import type { Database } from "./database"
import { parseInput } from "./input"
import { Refusal } from "./refusal"

export const taskText = {
  title: z.string().trim().min(1).max(150),
  details: z
    .string()
    .trim()
    .max(1000)
    .nullable()
    .transform((text) => text || null),
}
const shared = {
  ...taskText,
  days: z.int().min(-mostDaysApart).max(mostDaysApart),
  doer: z.enum(taskDoers),
  person: z.string().nullable(),
}
const newTask = z.strictObject({ ...shared, kind: z.enum(checklistKinds) })
const taskChange = z
  .strictObject({ ...shared, active: z.boolean() })
  .partial()
  // Who does the task is one choice, so both parts come together.
  .refine(({ doer, person }) => (doer === undefined) === (person === undefined))

export async function listUsualTasks(
  db: Database,
  actor: Actor
): Promise<UsualTask[]> {
  requireHr(actor)
  return db
    .select({
      id: usualTasks.id,
      kind: usualTasks.kind,
      title: usualTasks.title,
      details: usualTasks.details,
      days: usualTasks.days,
      doer: usualTasks.doer,
      person: { code: employees.code, fullName: employees.fullName },
      active: usualTasks.active,
    })
    .from(usualTasks)
    .leftJoin(employees, eq(employees.id, usualTasks.personId))
    .orderBy(asc(usualTasks.days), asc(usualTasks.title))
}

/** Finds who a task is for. Someone who has left can't get one. */
export async function findPerson(
  db: Database,
  code: string,
  today: string
): Promise<string> {
  const statuses = currentStatuses(db, today)
  const [person] = await db
    .select({ id: employees.id })
    .from(employees)
    .innerJoin(statuses, eq(statuses.employeeId, employees.id))
    .where(and(eq(employees.code, code), ne(statuses.status, "left")))
  if (!person) throw new Refusal("invalid", ["person"])
  return person.id
}

async function personIdFor(
  db: Database,
  { doer, person }: Pick<z.output<typeof newTask>, "doer" | "person">,
  today: string
): Promise<string | null> {
  if ((doer === "someone") !== (person !== null)) {
    throw new Refusal("invalid", ["person"])
  }
  return person === null ? null : findPerson(db, person, today)
}

export async function addUsualTask(
  db: Database,
  actor: Actor,
  today: string,
  input: unknown
): Promise<void> {
  requireHr(actor)
  const { person, ...task } = parseInput(newTask, input)

  await db.transaction(async (tx) => {
    const personId = await personIdFor(tx, { ...task, person }, today)
    const [{ id }] = await tx
      .insert(usualTasks)
      .values({ ...task, personId })
      .returning({ id: usualTasks.id })
    await tx.insert(activityLog).values({
      actorId: actor.userId,
      action: "usual_task.added",
      details: { id, field: task.title, kind: task.kind },
    })
  })
}

/** Checklists that were already started keep the task as it was. */
export async function changeUsualTask(
  db: Database,
  actor: Actor,
  today: string,
  id: string,
  input: unknown
): Promise<void> {
  requireHr(actor)
  const { person, ...changes } = parseInput(taskChange, input)
  if (Object.keys(changes).length === 0) throw new Refusal("nothing_changed")

  await db.transaction(async (tx) => {
    const { doer } = changes
    const personId =
      doer && person !== undefined
        ? await personIdFor(tx, { doer, person }, today)
        : undefined
    const [task] = await tx
      .update(usualTasks)
      .set({ ...changes, personId })
      .where(eq(usualTasks.id, id))
      .returning({ title: usualTasks.title })
    if (!task) throw new Refusal("not_found")
    await tx.insert(activityLog).values({
      actorId: actor.userId,
      action: "usual_task.changed",
      details: { id, field: task.title, changed: Object.keys(changes) },
    })
  })
}
