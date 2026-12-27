import { and, asc, count, eq, isNull, sql } from "drizzle-orm"
import { z } from "zod"

import {
  activityLog,
  employees,
  projects,
  taskEvents,
  tasks,
  taskSteps,
  templates,
  templateTasks,
} from "../db/schema"
import { daysBetween } from "../shared/leave-days"
import { longestProjectName, type ProjectKind } from "../shared/projects"
import {
  longestText,
  longestTitle,
  mostSteps,
  taskPriorities,
} from "../shared/tasks"
import {
  mostDaysApart,
  mostTemplateTasks,
  templateDoers,
  type TemplateDetails,
  type Templates,
  type TemplateTask,
} from "../shared/templates"
import type { Database } from "./database"
import { findPeople, stillWorking } from "./find-people"
import { parseInput } from "./input"
import { getProject } from "./projects"
import { Refusal } from "./refusal"
import type { Context } from "./tasks"

// Everyone can start a project from a template, and admins make and change
// them. Only HR starts projects from the two for joining and leaving.

const longText = z
  .string()
  .trim()
  .max(longestText)
  .nullable()
  .transform((text) => text || null)
const about = {
  name: z.string().trim().min(1).max(longestProjectName),
  description: longText,
}
const newTemplate = z.strictObject({
  ...about,
  projectId: z.uuid().nullable(),
})
const templateChanges = z.strictObject(about).partial()
const title = z.string().trim().min(1).max(longestTitle)
const taskInput = z.strictObject({
  title,
  details: longText,
  days: z.int().min(-mostDaysApart).max(mostDaysApart).nullable(),
  doer: z.enum(templateDoers),
  person: z.string().nullable(),
  priority: z.enum(taskPriorities),
  steps: z.array(title).max(mostSteps),
})

const canMakeTemplates = ({ actor }: Context) => actor.roles.includes("admin")

/** Admins only look after the two for joining and leaving. */
export const mayStart = (
  { actor }: Context,
  { kind }: { kind: ProjectKind | null }
) => kind === null || actor.roles.includes("hr")

/** Nobody else hears about those two. */
const visibleTo = (context: Context) =>
  canMakeTemplates(context) || context.actor.roles.includes("hr")
    ? undefined
    : isNull(templates.kind)

export async function listTemplates(context: Context): Promise<Templates> {
  const all = await context.db
    .select({
      id: templates.id,
      name: templates.name,
      description: templates.description,
      kind: templates.kind,
      tasks: count(templateTasks.id),
    })
    .from(templates)
    .leftJoin(templateTasks, eq(templateTasks.templateId, templates.id))
    .where(visibleTo(context))
    .groupBy(templates.id)
    .orderBy(asc(sql`lower(${templates.name})`))
  return {
    all: all.map((one) => ({ ...one, canStart: mayStart(context, one) })),
    canAdd: canMakeTemplates(context),
  }
}

/** Refuses as if it didn't exist when this person has nothing to do with it. */
export async function findTemplate(context: Context, id: string) {
  const [template] = await context.db
    .select()
    .from(templates)
    .where(and(eq(templates.id, id), visibleTo(context)))
  if (!template) throw new Refusal("not_found")
  return template
}

export async function getTemplate(
  context: Context,
  id: string
): Promise<TemplateDetails> {
  if (!canMakeTemplates(context)) throw new Refusal("not_allowed")
  const { name, description, kind } = await findTemplate(context, id)
  const rows: TemplateTask[] = await context.db
    .select({
      id: templateTasks.id,
      title: templateTasks.title,
      details: templateTasks.details,
      days: templateTasks.days,
      doer: templateTasks.doer,
      person: { code: employees.code, fullName: employees.fullName },
      priority: templateTasks.priority,
      steps: templateTasks.steps,
    })
    .from(templateTasks)
    .leftJoin(employees, eq(employees.id, templateTasks.personId))
    .where(eq(templateTasks.templateId, id))
    .orderBy(sql`${templateTasks.days} asc nulls last`, templateTasks.title)
  return {
    id,
    name,
    description,
    kind,
    tasks: rows,
    canRemove: kind === null,
  }
}

async function changeIt(
  context: Context,
  id: string,
  action: "template.added" | "template.changed" | "template.removed",
  work: (
    tx: Database,
    template: Awaited<ReturnType<typeof findTemplate>>
  ) => Promise<void>
): Promise<void> {
  const { db, actor } = context
  if (!canMakeTemplates(context)) throw new Refusal("not_allowed")
  await db.transaction(async (tx) => {
    const template = await findTemplate({ ...context, db: tx }, id)
    await work(tx, template)
    await tx.insert(activityLog).values({
      actorId: actor.userId,
      action,
      details: { id, field: template.name },
    })
  })
}

export async function addTemplate(
  context: Context,
  input: unknown
): Promise<string> {
  const { db, actor } = context
  if (!canMakeTemplates(context)) throw new Refusal("not_allowed")
  const { projectId, ...values } = parseInput(newTemplate, input)
  return db.transaction(async (tx) => {
    const copied = projectId
      ? await copyTasks({ ...context, db: tx }, projectId)
      : []
    const [{ id }] = await tx
      .insert(templates)
      .values(values)
      .returning({ id: templates.id })
    if (copied.length > 0) {
      await tx
        .insert(templateTasks)
        .values(copied.map((task) => ({ ...task, templateId: id })))
    }
    await tx.insert(activityLog).values({
      actorId: actor.userId,
      action: "template.added",
      details: { id, field: values.name },
    })
    return id
  })
}

/**
 * The tasks of a project that this person works on. Their days count back from
 * its end, or else from its last task.
 */
async function copyTasks(
  context: Context,
  projectId: string
): Promise<Omit<typeof templateTasks.$inferInsert, "templateId">[]> {
  const { db, today } = context
  const project = await getProject(context, projectId)
  // Whoever only reads it doesn't copy it, and nobody else sees who left.
  if (!project.isMember || project.kind) {
    throw new Refusal("invalid", ["projectId"])
  }
  const rows = await db
    .select({
      id: tasks.id,
      title: tasks.title,
      details: tasks.details,
      dueOn: tasks.dueOn,
      priority: tasks.priority,
      team: tasks.team,
      personId: tasks.assigneeId,
      isOwners: sql<boolean>`coalesce(${tasks.assigneeId} = ${projects.ownerId}, false)`,
      steps: sql<string[]>`array(select ${taskSteps.title} from ${taskSteps}
        where ${taskSteps.taskId} = ${tasks.id} order by ${taskSteps.id})`,
    })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(
      and(
        eq(tasks.projectId, projectId),
        sql`${tasks.status} <> 'cancelled'`,
        // One that repeats is in the template once, however often it was done.
        sql`not (
          exists (select 1 from ${taskEvents}
            where ${taskEvents.taskId} = ${tasks.id}
              and ${taskEvents.kind} = 'repeated')
          and exists (select 1 from ${tasks} as earlier
            where earlier.project_id = ${tasks.projectId}
              and earlier.title = ${tasks.title}
              and earlier.status <> 'cancelled'
              and earlier.created_at < ${tasks.createdAt})
        )`
      )
    )
  if (rows.length > mostTemplateTasks) {
    throw new Refusal("invalid", ["projectId"])
  }
  const working = await stillWorking(
    db,
    rows.flatMap(({ personId }) => personId ?? []),
    today
  )
  const days = rows.flatMap(({ dueOn }) => dueOn ?? []).sort()
  const mainDate = project.endsOn ?? days.at(-1)
  const daysOf = (dueOn: string | null) => {
    if (!dueOn || !mainDate) return null
    const days = daysBetween(mainDate, dueOn)
    return Math.max(-mostDaysApart, Math.min(mostDaysApart, days))
  }

  return rows.map(({ title, details, priority, steps, ...task }) => {
    const { dueOn, team, personId, isOwners } = task
    const isSomeone =
      !team && !isOwners && personId !== null && working.has(personId)
    return {
      title,
      details,
      priority,
      steps,
      days: daysOf(dueOn),
      doer: team ?? (isSomeone ? "someone" : "self"),
      personId: isSomeone ? personId : null,
    }
  })
}

export async function changeTemplate(
  context: Context,
  id: string,
  input: unknown
): Promise<void> {
  const changes = parseInput(templateChanges, input)
  if (Object.keys(changes).length === 0) throw new Refusal("nothing_changed")
  await changeIt(context, id, "template.changed", async (tx) => {
    await tx.update(templates).set(changes).where(eq(templates.id, id))
  })
}

/** Projects that were started from it are copies, so they stay. */
export const removeTemplate = (context: Context, id: string) =>
  changeIt(context, id, "template.removed", async (tx, { kind }) => {
    if (kind) throw new Refusal("not_allowed")
    await tx.delete(templates).where(eq(templates.id, id))
  })

async function readTask({ today }: Context, tx: Database, input: unknown) {
  const { person, ...values } = parseInput(taskInput, input)
  if ((values.doer === "someone") !== (person !== null)) {
    throw new Refusal("invalid", ["person"])
  }
  const [personId = null] =
    person === null ? [] : await findPeople(tx, [person], today, "person")
  return { ...values, personId }
}

export const addTemplateTask = (context: Context, id: string, input: unknown) =>
  changeIt(context, id, "template.changed", async (tx) => {
    const inIt = eq(templateTasks.templateId, id)
    if ((await tx.$count(templateTasks, inIt)) >= mostTemplateTasks) {
      throw new Refusal("invalid", ["title"])
    }
    await tx
      .insert(templateTasks)
      .values({ ...(await readTask(context, tx, input)), templateId: id })
  })

const isTask = (id: string, taskId: string) =>
  and(eq(templateTasks.id, taskId), eq(templateTasks.templateId, id))

export const changeTemplateTask = (
  context: Context,
  id: string,
  taskId: string,
  input: unknown
) =>
  changeIt(context, id, "template.changed", async (tx) => {
    const changed = await tx
      .update(templateTasks)
      .set(await readTask(context, tx, input))
      .where(isTask(id, taskId))
      .returning({ id: templateTasks.id })
    if (changed.length === 0) throw new Refusal("not_found")
  })

export const removeTemplateTask = (
  context: Context,
  id: string,
  taskId: string
) =>
  changeIt(context, id, "template.changed", async (tx) => {
    const removed = await tx
      .delete(templateTasks)
      .where(isTask(id, taskId))
      .returning({ id: templateTasks.id })
    if (removed.length === 0) throw new Refusal("not_found")
  })
