import { and, asc, eq, isNull, ne, or, sql } from "drizzle-orm"
import { z } from "zod"

import {
  employees,
  projectMembers,
  projects,
  taskEvents,
  tasks,
  taskSteps,
  templateTasks,
  users,
} from "../db/schema"
import { addDays } from "../shared/leave-days"
import {
  longestProjectName,
  mostMembers,
  type ProjectKind,
} from "../shared/projects"
import type { TaskTeam } from "../shared/tasks"
import { currentJobs, currentStatuses } from "./current"
import type { Database } from "./database"
import { log } from "./editing"
import { findPeople, stillWorking } from "./find-people"
import { hasRole } from "./has-role"
import { parseInput, plannedDate } from "./input"
import { refuseSecond, tellNewMembers } from "./projects"
import { Refusal } from "./refusal"
import { emailUrgentTask } from "./task-emails"
import { tellAboutNewTasks } from "./task-news"
import type { Context } from "./tasks"
import { findTemplate, mayStart } from "./templates"

const startInput = z.strictObject({
  name: z.string().trim().min(1).max(longestProjectName),
  date: plannedDate,
  person: z.string().nullable(),
  members: z.array(z.string()).max(mostMembers),
  isOpen: z.boolean(),
})

type Doer = { assigneeId: string | null; team: TaskTeam | null }
const teamOnly = (team: TaskTeam): Doer => ({ assigneeId: null, team })

/**
 * Makes a project with a copy of the template's tasks, and works out who does
 * each and by when. Later changes to the template don't touch it.
 */
export async function startFromTemplate(
  context: Context,
  templateId: string,
  input: unknown
): Promise<string> {
  const { db, actor, today } = context
  const ownerId = actor.employeeId
  if (!ownerId) throw new Refusal("not_allowed")
  const { person, name, date, members, isOpen } = parseInput(startInput, input)

  return db.transaction(async (tx) => {
    const template = await findTemplate({ ...context, db: tx }, templateId)
    if (!mayStart(context, template)) throw new Refusal("not_allowed")
    const { kind, description } = template
    const about = kind && (await findAbout(tx, ownerId, kind, person))
    if (!about && person !== null) throw new Refusal("invalid", ["person"])
    const samples = await tx
      .select()
      .from(templateTasks)
      .where(eq(templateTasks.templateId, templateId))
      .orderBy(sql`${templateTasks.days} asc nulls last`, templateTasks.title)
    if (samples.length === 0) throw new Refusal("invalid", ["template"])

    const doerOf = await findDoers(
      tx,
      today,
      about?.id ?? ownerId,
      samples.flatMap(({ personId }) => personId ?? []),
      // Without anyone who can do it, HR does it, or whoever starts this.
      about ? teamOnly("hr") : { assigneeId: ownerId, team: null },
      about !== null
    )
    const [{ id: projectId }] = await tx
      .insert(projects)
      .values({
        name,
        description: about ? null : description,
        ownerId,
        ...(about
          ? { kind: about.kind, aboutId: about.id, aboutDate: date }
          : { isOpen, endsOn: date }),
      })
      .returning({ id: projects.id })

    const doers = samples.map(doerOf)
    if (!about) {
      const chosen = await findPeople(tx, members, today, "members")
      const people = new Set([
        ...chosen,
        ...doers.flatMap(({ assigneeId }) => assigneeId ?? []),
      ])
      people.delete(ownerId)
      if (people.size > 0) {
        await tx
          .insert(projectMembers)
          .values([...people].map((employeeId) => ({ projectId, employeeId })))
      }
    }

    // One email for each, however many of their tasks are urgent. The others
    // are in the next morning's email.
    const told = new Set<string>()
    const created: Parameters<typeof tellAboutNewTasks>[4] = []
    for (const [index, sample] of samples.entries()) {
      const { title, details, priority, days, steps } = sample
      const [{ id: taskId }] = await tx
        .insert(tasks)
        .values({
          projectId,
          title,
          details,
          priority,
          // With short notice, nothing starts out as overdue.
          dueOn: days === null ? null : [addDays(date, days), today].sort()[1],
          ...doers[index],
          givenBy: actor.userId,
        })
        .returning({ id: tasks.id })
      if (steps.length > 0) {
        await tx
          .insert(taskSteps)
          .values(steps.map((title) => ({ taskId, title })))
      }
      await tx
        .insert(taskEvents)
        .values({ taskId, userId: actor.userId, kind: "created" })
      created.push({
        ...doers[index],
        id: taskId,
        title,
        isUrgent: priority === "urgent",
      })
      const doer = doers[index].assigneeId ?? doers[index].team!
      if (priority === "urgent" && !told.has(doer)) {
        told.add(doer)
        await emailUrgentTask(tx, today, actor, taskId)
      }
    }
    const project = { name, aboutId: about?.id ?? null }
    await tellAboutNewTasks(tx, today, actor, project, created)
    if (!about) await tellNewMembers(tx, today, actor, { id: projectId, name })
    if (about) {
      await log(tx, actor, about.id, "project.started", {
        projectId,
        field: about.kind,
      })
    }
    return projectId
  })
}

/** Whoever joins or leaves. Nobody in HR does this for themselves. */
async function findAbout(
  tx: Database,
  ownerId: string,
  kind: ProjectKind,
  code: string | null
) {
  const [person] = await tx
    .select({ id: employees.id, fullName: employees.fullName })
    .from(employees)
    .where(eq(employees.code, code ?? ""))
  if (!person) throw new Refusal("invalid", ["person"])
  if (person.id === ownerId) throw new Refusal("not_allowed")
  await refuseSecond(tx, person.id, kind)
  return { ...person, kind }
}

/** Says who does each task of a template now. */
async function findDoers(
  tx: Database,
  today: string,
  selfId: string,
  personIds: string[],
  otherwise: Doer,
  isAbout: boolean
): Promise<(task: typeof templateTasks.$inferSelect) => Doer> {
  const jobs = currentJobs(tx, today)
  const [job] = await tx
    .select({ managerId: jobs.managerId })
    .from(jobs)
    .where(eq(jobs.employeeId, selfId))
  const managerId = job?.managerId ?? null
  const working = await stillWorking(
    tx,
    [...personIds, ...(managerId ? [managerId] : [])],
    today
  )
  const only = isAbout && (await isOnlyOneInIt(tx, today, selfId))

  return ({ doer, personId }) => {
    if (doer === "hr") return teamOnly("hr")
    if (doer === "it") return teamOnly(only ? "hr" : "it")
    if (doer === "self") return { assigneeId: selfId, team: null }
    const id = doer === "manager" ? managerId : personId
    // Such as when the person who usually does it is the one who leaves.
    const canDo = id !== null && working.has(id) && !(isAbout && id === selfId)
    return canDo ? { assigneeId: id, team: null } : otherwise
  }
}

/** Then nobody in IT is left to do it for them. */
async function isOnlyOneInIt(
  tx: Database,
  today: string,
  employeeId: string
): Promise<boolean> {
  const statuses = currentStatuses(tx, today)
  const people = await tx
    .select({ employeeId: users.employeeId })
    .from(users)
    .leftJoin(statuses, eq(statuses.employeeId, users.employeeId))
    .where(
      and(
        hasRole(tx, "it"),
        isNull(users.disabledAt),
        or(isNull(statuses.status), ne(statuses.status, "left"))
      )
    )
    .orderBy(asc(users.id))
    .limit(2)
  return people.length === 1 && people[0].employeeId === employeeId
}
