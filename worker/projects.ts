import { and, asc, eq, isNull, or, sql, type SQL } from "drizzle-orm"
import { z } from "zod"

import { employees, projectMembers, projects, tasks } from "../db/schema"
import {
  longestProjectName,
  mostMembers,
  type ProjectDetails,
  type ProjectSummary,
} from "../shared/projects"
import { longestText } from "../shared/tasks"
import type { Database } from "./database"
import { findPeople } from "./find-people"
import { parseInput } from "./input"
import { Refusal } from "./refusal"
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
  endsOn: z.iso.date().nullable(),
}
const newProject = z.strictObject(fields)
const projectChanges = z
  .strictObject({ ...fields, owner: z.string() })
  .partial()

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

const seesProject = (context: Context) =>
  or(eq(projects.isOpen, true), isInProject(context.actor))

const toSummary = (
  context: Context,
  row: Awaited<ReturnType<typeof projectRows>>[number]
): ProjectSummary => ({
  id: row.id,
  name: row.name,
  owner: row.owner,
  isOpen: row.isOpen,
  endsOn: row.endsOn,
  closedAt: row.closedAt?.toISOString() ?? null,
  tasks: row.tasks,
  isOwner: row.ownerId === context.actor.employeeId,
  isMember: row.isMember,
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
    return id
  })
}

/** Locks the project, and refuses everyone but its owner. */
async function changeOwn(
  context: Context,
  id: string,
  work: (
    tx: Database,
    row: Awaited<ReturnType<typeof findProject>>
  ) => Promise<void>
): Promise<void> {
  await context.db.transaction(async (tx) => {
    await tx
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.id, id))
      .for("update")
    const row = await findProject({ ...context, db: tx }, id)
    if (row.ownerId !== context.actor.employeeId) {
      throw new Refusal("not_allowed")
    }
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
  })
}

/** Its open tasks stay with their people. Only new ones can't be added. */
export async function closeProject(
  context: Context,
  id: string,
  isClosing: boolean
): Promise<void> {
  await changeOwn(context, id, async (tx, row) => {
    if ((row.closedAt !== null) === isClosing) {
      throw new Refusal("already_decided")
    }
    await tx
      .update(projects)
      .set({ closedAt: isClosing ? new Date() : null })
      .where(eq(projects.id, id))
  })
}
