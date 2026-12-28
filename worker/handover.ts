import {
  and,
  asc,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  notInArray,
  or,
} from "drizzle-orm"

import {
  employees,
  projectMembers,
  projects,
  taskEvents,
  tasks,
  users,
} from "../db/schema"
import { currentJobs, currentStatuses } from "./current"
import type { Database } from "./database"
import { stillWorking } from "./find-people"
import { tell } from "./news"
import { tellHandedOver } from "./task-news"

/**
 * Every morning: whoever left the company hands their open tasks and projects
 * to their manager. What was given to HR or IT waits for that team again, and
 * so does everything for someone who joins or leaves. Private tasks stay as
 * they are, so nobody else ever sees them. A repeating task that they gave
 * belongs to whoever does it from now on, who can then change or stop it.
 */
export async function handOverWork(db: Database, today: string): Promise<void> {
  const statuses = currentStatuses(db, today)
  const left = db
    .select({ id: statuses.employeeId })
    .from(statuses)
    .where(eq(statuses.status, "left"))
  const goneGivers = db
    .select({ id: users.id })
    .from(users)
    .where(inArray(users.employeeId, left))
  await db.transaction(async (tx) => {
    const open = await tx
      .select({
        id: tasks.id,
        title: tasks.title,
        assigneeId: tasks.assigneeId,
        team: tasks.team,
        givenBy: tasks.givenBy,
        projectKind: projects.kind,
      })
      .from(tasks)
      .leftJoin(projects, eq(projects.id, tasks.projectId))
      .where(
        and(
          inArray(tasks.assigneeId, left),
          or(
            inArray(tasks.status, ["todo", "in_progress"]),
            // What they finished still waits for its check, if there is anyone
            // left who does that.
            and(
              eq(tasks.status, "to_check"),
              isNull(tasks.projectId),
              inArray(tasks.givenBy, goneGivers)
            )
          ),
          eq(tasks.isPrivate, false)
        )
      )
      .for("update", { of: tasks })
    const owned = await tx
      .select({
        id: projects.id,
        name: projects.name,
        ownerId: projects.ownerId,
        ownerName: employees.fullName,
      })
      .from(projects)
      .innerJoin(employees, eq(employees.id, projects.ownerId))
      .where(
        and(
          inArray(projects.ownerId, left),
          isNull(projects.closedAt),
          // All of HR decides about the others.
          isNull(projects.kind)
        )
      )
      .for("update", { of: projects })
    const repeating = await tx
      .select({ id: tasks.id, assigneeId: tasks.assigneeId })
      .from(tasks)
      .where(
        and(
          isNotNull(tasks.repeats),
          isNotNull(tasks.assigneeId),
          inArray(tasks.givenBy, goneGivers),
          notInArray(tasks.status, ["done", "cancelled"]),
          eq(tasks.isPrivate, false),
          // Its owner, or HR, can change what is in a project.
          isNull(tasks.projectId)
        )
      )
      .for("update")
    if (open.length + owned.length + repeating.length === 0) return

    const heirs = await findHeirs(tx, today)
    const logins = new Map(
      (
        await tx
          .select({ id: users.id, employeeId: users.employeeId })
          .from(users)
      ).map(({ id, employeeId }) => [employeeId, id])
    )

    const handed: Parameters<typeof tellHandedOver>[2] = []
    const nowWith = new Map<string, string | null>()
    for (const task of open) {
      const from = task.assigneeId!
      const heir = heirs(from)
      const team = task.team ?? (task.projectKind || !heir ? "hr" : null)
      const to = { assigneeId: team ? null : heir, team }
      nowWith.set(task.id, to.assigneeId)
      await tx
        .update(tasks)
        .set({
          ...to,
          // Someone new starts from the beginning.
          status: "todo",
          // Nobody checks their own work.
          ...(to.assigneeId &&
            logins.get(to.assigneeId) === task.givenBy && {
              needsCheck: false,
            }),
        })
        .where(eq(tasks.id, task.id))
      await tx.insert(taskEvents).values({
        ...to,
        taskId: task.id,
        userId: logins.get(from) ?? task.givenBy,
        kind: "handed_over",
      })
      handed.push({ ...to, id: task.id, title: task.title, fromId: from })
    }
    await tellHandedOver(tx, today, handed)
    for (const { id, assigneeId } of repeating) {
      const doer = nowWith.has(id) ? nowWith.get(id) : assigneeId
      const givenBy = doer && logins.get(doer)
      if (!givenBy) continue
      await tx
        .update(tasks)
        .set({ givenBy, needsCheck: false })
        .where(eq(tasks.id, id))
    }
    for (const { id, name, ownerId, ownerName } of owned) {
      const heir = heirs(ownerId) ?? (await findMember(tx, id, today))
      if (!heir) continue
      await tx
        .update(projects)
        .set({ ownerId: heir })
        .where(eq(projects.id, id))
      // The owner isn't listed as a member too.
      await tx
        .delete(projectMembers)
        .where(
          and(
            eq(projectMembers.projectId, id),
            eq(projectMembers.employeeId, heir)
          )
        )
      await tell(tx, today, eq(users.employeeId, heir), {
        kind: "project_joined",
        by: null,
        text: `A project of ${ownerName}, who left, is yours now`,
        detail: name,
        path: `/projects/${id}`,
      })
    }
  })
}

/** Finds someone's manager, or the next one above who still works here. */
export async function findHeirs(
  tx: Database,
  today: string
): Promise<(employeeId: string) => string | null> {
  const jobs = currentJobs(tx, today)
  const rows = await tx
    .select({ id: jobs.employeeId, managerId: jobs.managerId })
    .from(jobs)
  const managers = new Map(rows.map(({ id, managerId }) => [id, managerId]))
  const working = await stillWorking(tx, [...managers.keys()], today)

  return (employeeId) => {
    const seen = new Set<string>()
    let next = managers.get(employeeId) ?? null
    // Someone could be above themselves by mistake.
    while (next && !working.has(next) && !seen.has(next)) {
      seen.add(next)
      next = managers.get(next) ?? null
    }
    return next && working.has(next) ? next : null
  }
}

/** Without a manager, a member goes on with the project. */
async function findMember(
  tx: Database,
  projectId: string,
  today: string
): Promise<string | null> {
  const statuses = currentStatuses(tx, today)
  const [member] = await tx
    .select({ id: employees.id })
    .from(projectMembers)
    .innerJoin(employees, eq(employees.id, projectMembers.employeeId))
    .innerJoin(statuses, eq(statuses.employeeId, employees.id))
    .where(
      and(eq(projectMembers.projectId, projectId), ne(statuses.status, "left"))
    )
    .orderBy(asc(employees.joiningDate))
    .limit(1)
  return member?.id ?? null
}
