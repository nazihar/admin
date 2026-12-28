import {
  and,
  asc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  notInArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm"
import { z } from "zod"

import {
  employees,
  projectMembers,
  projects,
  statusHistory,
  taskEvents,
  tasks,
  templates,
  users,
} from "../db/schema"
import {
  longestProjectName,
  mostMembers,
  type ProjectDetails,
  type ExpectedPerson,
  type ProjectKind,
  type ProjectSummary,
} from "../shared/projects"
import { longestText } from "../shared/tasks"
import type { Actor } from "./actor"
import type { Database } from "./database"
import { log } from "./editing"
import { getHeldEquipment } from "./equipment"
import { findPeople } from "./find-people"
import { parseInput, plannedDate } from "./input"
import { settle, tell } from "./news"
import { Refusal } from "./refusal"
import { addDays } from "../shared/leave-days"
import { taskPath } from "./task-news"
import { isInProject, listProjectTasks, type Context } from "./tasks"

// A project is seen by its owner and members, and by everyone if it is open.
// Its owner decides about it. Who may do what with its tasks is in
// worker/tasks.ts.

const fields = {
  name: z.string().trim().min(1).max(longestProjectName),
  description: z
    .string()
    .trim()
    .max(longestText)
    .nullable()
    .transform((text) => text || null),
  members: z.array(z.string()).max(mostMembers),
  isOpen: z.boolean(),
  endsOn: plannedDate.nullable(),
}
const newProject = z.strictObject(fields)
const projectChanges = z
  .strictObject({ ...fields, owner: z.string() })
  .partial()

const isOpenTask = notInArray(tasks.status, ["done", "cancelled"])

const countTasks = (condition: SQL) =>
  sql<number>`(select count(*)::int from ${tasks}
    where ${tasks.projectId} = ${projects.id} and ${condition})`

function projectRows({ db, actor, today }: Context) {
  return db
    .select({
      id: projects.id,
      name: projects.name,
      description: projects.description,
      ownerId: projects.ownerId,
      owner: { code: employees.code, fullName: employees.fullName },
      isOpen: projects.isOpen,
      endsOn: projects.endsOn,
      createdAt: projects.createdAt,
      closedAt: projects.closedAt,
      isMember: isInProject(actor),
      kind: projects.kind,
      aboutId: projects.aboutId,
      aboutDate: projects.aboutDate,
      tasks: {
        done: countTasks(sql`${tasks.status} = 'done'`),
        total: countTasks(sql`${tasks.status} <> 'cancelled'`),
        overdue: countTasks(
          sql`${tasks.status} not in ('done', 'cancelled') and ${tasks.dueOn} < ${today}::date`
        ),
      },
    })
    .from(projects)
    .innerJoin(employees, eq(employees.id, projects.ownerId))
    .$dynamic()
}

type ProjectRow = Awaited<ReturnType<typeof projectRows>>[number]

const seesProject = (context: Context) =>
  or(eq(projects.isOpen, true), isInProject(context.actor))

const toSummary = (context: Context, row: ProjectRow): ProjectSummary => ({
  id: row.id,
  name: row.name,
  owner: row.owner,
  isOpen: row.isOpen,
  endsOn: row.aboutDate ?? row.endsOn,
  closedAt: row.closedAt?.toISOString() ?? null,
  tasks: row.tasks,
  // Whoever sees a project about someone who joins or leaves is in HR.
  isOwner: row.kind ? row.isMember : row.ownerId === context.actor.employeeId,
  isMember: row.isMember,
  kind: row.kind,
})

export async function listProjects(
  context: Context
): Promise<ProjectSummary[]> {
  const rows = await projectRows(context)
    .where(seesProject(context))
    .orderBy(asc(sql`lower(${projects.name})`))
  return rows.map((row) => toSummary(context, row))
}

/** Refuses as if the project didn't exist when this person may not see it. */
async function findProject(context: Context, id: string) {
  const [row] = await projectRows(context).where(
    and(eq(projects.id, id), seesProject(context))
  )
  if (!row) throw new Refusal("not_found")
  return row
}

export async function getProject(
  context: Context,
  id: string
): Promise<ProjectDetails> {
  const row = await findProject(context, id)
  const members = await context.db
    .select({ code: employees.code, fullName: employees.fullName })
    .from(projectMembers)
    .innerJoin(employees, eq(employees.id, projectMembers.employeeId))
    .where(eq(projectMembers.projectId, id))
    .orderBy(asc(employees.fullName))
  return {
    ...toSummary(context, row),
    description: row.description,
    createdAt: row.createdAt.toISOString(),
    members,
    tasks: await listProjectTasks(context, id),
    canAddTasks: row.isMember && row.closedAt === null,
    about: await findAbout(context, row),
  }
}

async function findAbout(
  { db }: Context,
  { kind, aboutId, aboutDate }: ProjectRow
): Promise<ProjectDetails["about"]> {
  if (!aboutId || !aboutDate) return null
  const [employee] = await db
    .select({ code: employees.code, fullName: employees.fullName })
    .from(employees)
    .where(eq(employees.id, aboutId))
  return {
    employee,
    date: aboutDate,
    equipment: kind === "leaving" ? await getHeldEquipment(db, aboutId) : [],
  }
}

/** For putting a task in a project: its members do, until it is closed. */
export async function requireProject(
  { db, actor }: Context,
  id: string
): Promise<void> {
  const [project] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(
      and(eq(projects.id, id), isNull(projects.closedAt), isInProject(actor))
    )
    // It can't be closed meanwhile.
    .for("share", { of: projects })
  if (!project) throw new Refusal("invalid", ["projectId"])
}

async function setMembers(
  tx: Database,
  projectId: string,
  ownerId: string,
  people: string[]
): Promise<void> {
  await tx.delete(projectMembers).where(eq(projectMembers.projectId, projectId))
  const members = [...new Set(people)].filter((one) => one !== ownerId)
  if (members.length === 0) return
  await tx
    .insert(projectMembers)
    .values(members.map((employeeId) => ({ projectId, employeeId })))
}

/** For those who weren't in it before. */
export async function tellNewMembers(
  tx: Database,
  today: string,
  actor: Actor,
  { id, name }: { id: string; name: string },
  before: string[] = []
): Promise<void> {
  const isMember = inArray(
    users.employeeId,
    tx
      .select({ id: projectMembers.employeeId })
      .from(projectMembers)
      .where(eq(projectMembers.projectId, id))
  )
  await tell(
    tx,
    today,
    and(
      isMember,
      before.length > 0 ? notInArray(users.employeeId, before) : undefined
    ),
    {
      kind: "project_joined",
      by: actor.userId,
      text: "added you to a project",
      detail: name,
      path: projectPath(id),
    }
  )
}

export const projectPath = (id: string) => `/projects/${id}`

export async function addProject(
  { db, actor, today }: Context,
  input: unknown
): Promise<string> {
  const ownerId = actor.employeeId
  if (!ownerId) throw new Refusal("not_allowed")
  const { members, ...values } = parseInput(newProject, input)
  return db.transaction(async (tx) => {
    const people = await findPeople(tx, members, today, "members")
    const [{ id }] = await tx
      .insert(projects)
      .values({ ...values, ownerId })
      .returning({ id: projects.id })
    await setMembers(tx, id, ownerId, people)
    await tellNewMembers(tx, today, actor, { id, name: values.name })
    return id
  })
}

/** Locks the project, and refuses everyone but its owner. */
async function changeOwn(
  context: Context,
  id: string,
  work: (tx: Database, row: ProjectRow) => Promise<void>
): Promise<void> {
  await context.db.transaction(async (tx) => {
    await tx
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.id, id))
      .for("update")
    const row = await findProject({ ...context, db: tx }, id)
    if (!toSummary(context, row).isOwner) throw new Refusal("not_allowed")
    await work(tx, row)
  })
}

export async function changeProject(
  context: Context,
  id: string,
  input: unknown
): Promise<void> {
  const { owner, members, ...values } = parseInput(projectChanges, input)
  await changeOwn(context, id, async (tx, row) => {
    // Its people come from whoever joins or leaves, and its date has a rule of
    // its own.
    const fixed = [owner, members, values.isOpen, values.endsOn]
    if (row.kind && fixed.some((value) => value !== undefined)) {
      throw new Refusal("not_allowed")
    }
    const earlier = await tx
      .select({ id: employees.id, code: employees.code })
      .from(projectMembers)
      .innerJoin(employees, eq(employees.id, projectMembers.employeeId))
      .where(eq(projectMembers.projectId, id))
    const [ownerId] =
      owner && owner !== row.owner.code
        ? await findPeople(tx, [owner], context.today, "owner")
        : [row.ownerId]
    // Someone who left since then can stay on the list.
    const isKept = ({ code }: { code: string }) =>
      !members || members.includes(code)
    const added = (members ?? []).filter(
      (code) => !earlier.some((one) => one.code === code)
    )
    const people = [
      ...earlier.filter(isKept).map((one) => one.id),
      ...(await findPeople(tx, added, context.today, "members")),
    ]
    // Whoever owned it goes on working on it.
    if (ownerId !== row.ownerId) people.push(row.ownerId)
    await setMembers(tx, id, ownerId, people)
    await tx
      .update(projects)
      .set({ ...values, ownerId })
      .where(eq(projects.id, id))
    const { actor, today } = context
    const name = values.name ?? row.name
    if (ownerId !== row.ownerId) {
      await tell(tx, today, eq(users.employeeId, ownerId), {
        kind: "project_joined",
        by: actor.userId,
        text: "made you the owner of a project",
        detail: name,
        path: projectPath(id),
      })
    }
    await tellNewMembers(tx, today, actor, { id, name }, [
      ...earlier.map((one) => one.id),
      row.ownerId,
    ])
  })
}

/** There is one open project at a time for someone who joins, or leaves. */
export async function refuseSecond(
  tx: Database,
  employeeId: string,
  kind: ProjectKind
): Promise<void> {
  // Locked, so that two people can't start or open them at once.
  await tx
    .select({ id: employees.id })
    .from(employees)
    .where(eq(employees.id, employeeId))
    .for("update")
  const [open] = await tx
    .select({ id: projects.id })
    .from(projects)
    .where(
      and(
        eq(projects.aboutId, employeeId),
        eq(projects.kind, kind),
        isNull(projects.closedAt)
      )
    )
  if (open) throw new Refusal("already_pending", ["person"])
}

/**
 * Its open tasks stay with their people. Only new ones can't be added. If
 * someone doesn't join or leave after all, nobody has to do them anymore.
 */
export async function closeProject(
  context: Context,
  id: string,
  isClosing: boolean
): Promise<void> {
  await changeOwn(context, id, async (tx, row) => {
    if ((row.closedAt !== null) === isClosing) {
      throw new Refusal("already_decided")
    }
    if (row.kind && !isClosing) await refuseSecond(tx, row.aboutId!, row.kind)
    await tx
      .update(projects)
      .set({ closedAt: isClosing ? new Date() : null })
      .where(eq(projects.id, id))
    await tell(
      tx,
      context.today,
      inArray(
        users.employeeId,
        tx
          .select({ id: projectMembers.employeeId })
          .from(projectMembers)
          .where(eq(projectMembers.projectId, id))
      ),
      {
        kind: "project_closed",
        by: context.actor.userId,
        text: isClosing ? "closed a project" : "opened a project again",
        detail: row.name,
        path: projectPath(id),
      }
    )
    if (!row.kind) return
    await log(
      tx,
      context.actor,
      row.aboutId!,
      isClosing ? "project.closed" : "project.reopened",
      { projectId: id, field: row.kind }
    )
    if (!isClosing) return
    const cancelled = await tx
      .update(tasks)
      .set({ status: "cancelled", closedAt: new Date() })
      .where(and(eq(tasks.projectId, id), isOpenTask))
      .returning({ taskId: tasks.id })
    await settle(
      tx,
      cancelled.map(({ taskId }) => taskPath(taskId))
    )
    if (cancelled.length > 0) {
      await tx.insert(taskEvents).values(
        cancelled.map(({ taskId }) => ({
          taskId,
          userId: context.actor.userId,
          kind: "cancelled" as const,
        }))
      )
    }
  })
}

const dateInput = z.strictObject({ date: plannedDate })

/** When someone joins or leaves on another day, its open tasks move along. */
export async function moveProject(
  context: Context,
  id: string,
  input: unknown
): Promise<void> {
  const { date } = parseInput(dateInput, input)
  await changeOwn(context, id, async (tx, row) => {
    if (!row.kind || row.closedAt) throw new Refusal("not_allowed")
    if (row.aboutDate === date) throw new Refusal("nothing_changed", ["date"])
    await tx
      .update(projects)
      .set({ aboutDate: date })
      .where(eq(projects.id, id))
    const moved = await tx
      .update(tasks)
      .set({
        dueOn: sql`${tasks.dueOn} + (${date}::date - ${row.aboutDate}::date)`,
        repeatsFrom: sql`case when ${tasks.repeats} is not null
          then ${tasks.dueOn} + (${date}::date - ${row.aboutDate}::date) end`,
      })
      .where(and(eq(tasks.projectId, id), isOpenTask, isNotNull(tasks.dueOn)))
      .returning({ taskId: tasks.id })
    if (moved.length > 0) {
      await tx.insert(taskEvents).values(
        moved.map(({ taskId }) => ({
          taskId,
          userId: context.actor.userId,
          kind: "changed" as const,
          changed: ["dueOn"],
        }))
      )
    }
    await log(tx, context.actor, row.aboutId!, "project.moved", {
      projectId: id,
      field: row.kind,
      date,
    })
  })
}

/** Around the date of a closed project, it isn't suggested again. */
const daysAround = 30

/** A new person is suggested for this long. */
const daysToStart = 14

/** For HR: who joins or leaves soon, without a project for that yet. */
export async function listExpectedPeople({
  db,
  actor,
  today,
}: Context): Promise<ExpectedPerson[]> {
  // Whoever starts a project owns it, which takes an employee record.
  if (!actor.roles.includes("hr") || !actor.employeeId) return []
  const kinds = await db
    .select({ id: templates.id, kind: templates.kind })
    .from(templates)
    .where(isNotNull(templates.kind))
  const templateFor = (kind: ProjectKind) =>
    kinds.find((one) => one.kind === kind)!.id
  // A date can be corrected in the project only. But who stayed after all and
  // leaves much later is suggested again.
  const isMissing = (kind: ProjectKind, date: SQL) =>
    and(
      sql`${employees.id} is distinct from ${actor.employeeId}::uuid`,
      sql`not exists (select 1 from ${projects}
        where ${projects.aboutId} = ${employees.id}
          and ${projects.kind} = ${kind}
          and (${projects.closedAt} is null or abs(${projects.aboutDate} - (${date})) <= ${daysAround}))`
    )
  const employee = { code: employees.code, fullName: employees.fullName }
  const joining = await db
    .select({ employee, date: employees.joiningDate })
    .from(employees)
    .where(
      and(
        gte(employees.joiningDate, addDays(today, -daysToStart)),
        isMissing("joining", sql`${employees.joiningDate}`)
      )
    )
    .orderBy(asc(employees.joiningDate))
  // The status "Left" starts on the day after the last one.
  const leaving = await db
    .select({ employee, leftFrom: statusHistory.effectiveFrom })
    .from(statusHistory)
    .innerJoin(employees, eq(employees.id, statusHistory.employeeId))
    .where(
      and(
        eq(statusHistory.status, "left"),
        gt(statusHistory.effectiveFrom, today),
        isMissing("leaving", sql`${statusHistory.effectiveFrom} - 1`)
      )
    )
    .orderBy(asc(statusHistory.effectiveFrom))
  return [
    ...joining.map((one) => ({
      ...one,
      kind: "joining" as const,
      templateId: templateFor("joining"),
    })),
    ...leaving.map(({ employee, leftFrom }) => ({
      employee,
      kind: "leaving" as const,
      date: addDays(leftFrom, -1),
      templateId: templateFor("leaving"),
    })),
  ]
}
