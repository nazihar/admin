import { and, eq, inArray, sql } from "drizzle-orm"
import { z } from "zod"

import {
  employees,
  projects,
  taskEvents,
  taskFollowers,
  tasks,
  taskSteps,
  taskViews,
} from "../db/schema"
import { taskRepeats } from "../shared/repeats"
import {
  isClosed,
  longestComment,
  longestText,
  longestTitle,
  mostSteps,
  taskPriorities,
  taskStatuses,
  taskTeams,
  type TaskEventKind,
  type TaskStatus,
} from "../shared/tasks"
import type { Actor } from "./actor"
import { currentJobs } from "./current"
import type { Database } from "./database"
import { findPeople } from "./find-people"
import { parseInput, plannedDate } from "./input"
import { Refusal } from "./refusal"
import { requireProject } from "./projects"
import { repeatTask } from "./repeat-task"
import { emailUrgentTask } from "./task-emails"
import { tellAboutTask } from "./task-news"
import {
  canComment,
  canHandBack,
  findTask,
  movesOf,
  whomCanAssign,
  type Context,
  type Roles,
  type TaskRow,
} from "./tasks"

const title = z.string().trim().min(1).max(longestTitle)
const details = z
  .string()
  .trim()
  .max(longestText)
  .nullable()
  .transform((text) => text || null)
const comment = z.string().trim().min(1).max(longestComment)
const mostPeople = 50
const codes = z.array(z.string()).max(mostPeople)
const who = {
  person: z.string().nullable(),
  team: z.enum(taskTeams).nullable(),
}

const editable = {
  title,
  details,
  dueOn: plannedDate.nullable(),
  priority: z.enum(taskPriorities),
  needsCheck: z.boolean(),
  isPrivate: z.boolean(),
  repeats: z.enum(taskRepeats).nullable(),
  followers: codes,
  projectId: z.uuid().nullable(),
}
const newTask = z.strictObject({
  ...editable,
  ...who,
  projectId: editable.projectId.default(null),
  repeats: editable.repeats.default(null),
  steps: z.array(title).max(mostSteps),
})
const taskChanges = z.strictObject(editable).partial()
const assignment = z.strictObject(who)
const commentInput = z.strictObject({
  message: comment,
  mentions: codes.default([]),
})
const handBackInput = z.strictObject({ message: comment })
const moveInput = z.strictObject({
  status: z.enum(taskStatuses),
  message: comment.nullable().default(null),
})
const seenInput = z.strictObject({ event: z.int().positive() })
const stepInput = z.strictObject({ title })
const stepChange = z.strictObject({ isDone: z.boolean() })

/** Exactly one of a person and a team. */
async function findWho(
  db: Database,
  { person, team }: z.output<typeof assignment>,
  today: string
): Promise<Pick<typeof tasks.$inferInsert, "assigneeId" | "team">> {
  if ((person === null) === (team === null)) {
    throw new Refusal("invalid", ["person"])
  }
  if (person === null) return { assigneeId: null, team }
  const [assigneeId] = await findPeople(db, [person], today, "person")
  return { assigneeId, team: null }
}

type Event = Omit<typeof taskEvents.$inferInsert, "taskId" | "userId">

/** Call it after the change, because the bell tells about it as it is now. */
async function addEvent(
  tx: Database,
  { actor, today }: Pick<Context, "actor" | "today">,
  taskId: string,
  event: Event
): Promise<void> {
  await tx.insert(taskEvents).values({ ...event, taskId, userId: actor.userId })
  await tellAboutTask(tx, today, actor, taskId, event)
}

/** Up to the last event that was on the screen, so nothing newer gets lost. */
export async function markTaskSeen(
  context: Context,
  id: string,
  input: unknown
): Promise<void> {
  const { event } = parseInput(seenInput, input)
  const { db, actor } = context
  await findTask(context, id)
  await db
    .insert(taskViews)
    .select(
      db
        .select({
          taskId: taskEvents.taskId,
          userId: sql<string>`${actor.userId}::uuid`.as("user_id"),
          seenEvent: taskEvents.id,
        })
        .from(taskEvents)
        .where(and(eq(taskEvents.taskId, id), eq(taskEvents.id, event)))
    )
    .onConflictDoUpdate({
      target: [taskViews.taskId, taskViews.userId],
      set: {
        seenEvent: sql`greatest(${taskViews.seenEvent}, excluded.seen_event)`,
      },
    })
}

/** Locks the task, so that two people can't change it at once. */
async function change<T>(
  context: Context,
  id: string,
  work: (tx: Database, row: TaskRow, roles: Roles) => Promise<T>
): Promise<T> {
  return context.db.transaction(async (tx) => {
    // First its project, as whoever closes that does, so that nothing gets
    // added while it closes and neither waits for the other.
    await tx
      .select({ id: projects.id })
      .from(projects)
      .where(
        inArray(
          projects.id,
          tx.select({ id: tasks.projectId }).from(tasks).where(eq(tasks.id, id))
        )
      )
      .for("share")
    await tx
      .select({ id: tasks.id })
      .from(tasks)
      .where(eq(tasks.id, id))
      .for("update")
    const { row, roles } = await findTask({ ...context, db: tx }, id)
    return work(tx, row, roles)
  })
}

export async function addTask(
  context: Context,
  input: unknown
): Promise<string> {
  const { db, actor, today } = context
  const { person, team, steps, followers, ...values } = parseInput(
    newTask,
    input
  )
  if (values.repeats && !values.dueOn) throw new Refusal("invalid", ["dueOn"])
  return db.transaction(async (tx) => {
    const forWhom = await findWho(tx, { person, team }, today)
    const isOwn = isOwnTask(actor, forWhom.assigneeId ?? null)
    if (values.projectId) {
      await requireProject({ ...context, db: tx }, values.projectId)
    }
    const [{ id }] = await tx
      .insert(tasks)
      .values({
        ...values,
        ...forWhom,
        repeatsFrom: values.repeats && values.dueOn,
        givenBy: actor.userId,
        // Nobody checks their own work, and only an own task can be private.
        needsCheck: values.needsCheck && !isOwn,
        isPrivate: values.isPrivate && isOwn && !values.projectId,
      })
      .returning({ id: tasks.id })
    if (steps.length > 0) {
      await tx
        .insert(taskSteps)
        .values(steps.map((title) => ({ taskId: id, title })))
    }
    await addFollowers(
      tx,
      id,
      await findPeople(tx, followers, today, "followers")
    )
    await addEvent(tx, context, id, { kind: "created" })
    if (values.priority === "urgent") {
      await emailUrgentTask(tx, today, actor, id)
    }
    return id
  })
}

const isOwnTask = (actor: Actor, assigneeId: string | null) =>
  actor.employeeId !== null && assigneeId === actor.employeeId

async function addFollowers(tx: Database, taskId: string, people: string[]) {
  if (people.length === 0) return
  await tx
    .insert(taskFollowers)
    .values(people.map((employeeId) => ({ taskId, employeeId })))
    .onConflictDoNothing()
}

/** Only whoever gave a task changes what it asks for. */
export async function changeTask(
  context: Context,
  id: string,
  input: unknown
): Promise<void> {
  const { followers, ...wanted } = parseInput(taskChanges, input)
  const { actor, today } = context
  await change(context, id, async (tx, row, roles) => {
    if (!roles.gives) throw new Refusal("not_allowed")
    if (isClosed(row.status)) throw new Refusal("already_decided")
    const isOwn = isGiversOwn(row, row.assigneeId)
    const [before] = await tx.select().from(tasks).where(eq(tasks.id, id))
    const { projectId = before.projectId } = wanted
    if (projectId && projectId !== before.projectId) {
      await requireProject({ ...context, db: tx }, projectId)
      if (before.isPrivate) wanted.isPrivate = false
    }
    // The whole team sees what is given to it, and a project what is in it.
    if (wanted.isPrivate && (!isOwn || row.team || projectId))
      throw new Refusal("invalid", ["isPrivate"])
    if (wanted.needsCheck && isOwn) throw new Refusal("invalid", ["needsCheck"])

    const { dueOn = before.dueOn, repeats = before.repeats } = wanted
    if (repeats && !dueOn) throw new Refusal("invalid", ["dueOn"])
    const isMoved = dueOn !== before.dueOn || repeats !== before.repeats

    const changed = Object.entries(wanted).flatMap(([field, value]) =>
      value !== undefined && value !== before[field as keyof typeof wanted]
        ? [field]
        : []
    )
    if (followers) {
      const earlier = await tx
        .select({ id: employees.id, code: employees.code })
        .from(taskFollowers)
        .innerJoin(employees, eq(employees.id, taskFollowers.employeeId))
        .where(eq(taskFollowers.taskId, id))
      // Someone who left since then can stay on the list.
      const kept = earlier.filter(({ code }) => followers.includes(code))
      const added = followers.filter(
        (code) => !kept.some((one) => one.code === code)
      )
      const people = [
        ...kept.map((one) => one.id),
        ...(await findPeople(tx, added, today, "followers")),
      ]
      const isSame =
        earlier.length === people.length &&
        earlier.every((one) => people.includes(one.id))
      if (!isSame) {
        await tx.delete(taskFollowers).where(eq(taskFollowers.taskId, id))
        await addFollowers(tx, id, people)
        changed.push("followers")
      }
    }
    if (changed.length === 0) throw new Refusal("nothing_changed")
    await tx
      .update(tasks)
      .set({
        ...wanted,
        // Without a check, what waits for one goes on.
        ...(wanted.needsCheck === false && row.status === "to_check"
          ? { status: "in_progress" }
          : {}),
        title: wanted.title ?? before.title,
        ...(isMoved && { repeatsFrom: repeats && dueOn }),
      })
      .where(eq(tasks.id, id))
    await addEvent(tx, context, id, { kind: "changed", changed })
    if (wanted.priority === "urgent" && changed.includes("priority")) {
      await emailUrgentTask(tx, today, actor, id)
    }
  })
}

/** The giver chooses anyone, and a manager someone in their own team. */
export async function assignTask(
  context: Context,
  id: string,
  input: unknown
): Promise<void> {
  const { db, actor, today } = context
  const wanted = parseInput(assignment, input)
  const forWhom = await findWho(db, wanted, today)
  await change(context, id, async (tx, row, roles) => {
    const range = whomCanAssign(row, roles)
    if (!range) {
      throw new Refusal(
        isClosed(row.status) ? "already_decided" : "not_allowed"
      )
    }
    if (range === "team") {
      const isInTeam =
        forWhom.assigneeId &&
        (forWhom.assigneeId === actor.employeeId ||
          (await reportsTo(tx, forWhom.assigneeId, actor.employeeId, today)))
      if (!isInTeam) throw new Refusal("invalid", ["person"])
    }
    if (
      forWhom.assigneeId
        ? forWhom.assigneeId === row.assigneeId
        : row.assigneeId === null && forWhom.team === row.team
    ) {
      throw new Refusal("nothing_changed", ["person"])
    }
    await tx
      .update(tasks)
      .set({
        ...forWhom,
        // Passed on by a manager, it stays the team's.
        ...(range === "team" && { team: row.team }),
        // Someone new starts from the beginning.
        status: "todo",
        isPrivate: false,
        ...(isGiversOwn(row, forWhom.assigneeId) && { needsCheck: false }),
      })
      .where(eq(tasks.id, id))
    // Whoever had it before would otherwise see it vanish.
    if (row.assigneeId && row.assigneeId !== row.giverId) {
      await addFollowers(tx, id, [row.assigneeId])
    }
    await addEvent(tx, context, id, { kind: "assigned", ...forWhom })
    if (row.priority === "urgent") {
      await emailUrgentTask(tx, today, actor, id)
    }
  })
}

const isGiversOwn = (row: TaskRow, assigneeId: string | null | undefined) =>
  row.giverId !== null && assigneeId === row.giverId

async function reportsTo(
  db: Database,
  employeeId: string,
  managerId: string | null,
  today: string
): Promise<boolean> {
  const jobs = currentJobs(db, today)
  const [job] = await db
    .select({ managerId: jobs.managerId })
    .from(jobs)
    .where(eq(jobs.employeeId, employeeId))
  return managerId !== null && job?.managerId === managerId
}

/** Nobody checks their own work. */
const takenBy = (
  { employeeId }: Actor,
  { isGiver }: Roles,
  { repeats }: TaskRow
) => ({
  assigneeId: employeeId,
  // The next one can be someone else's, who does need the check.
  ...(isGiver && !repeats && { needsCheck: false }),
})

/** Someone in HR or IT becomes the one who does it. */
export async function takeTask(context: Context, id: string): Promise<void> {
  await change(context, id, async (tx, row, roles) => {
    if (!roles.canTake) {
      throw new Refusal(roles.follows ? "already_decided" : "not_allowed")
    }
    await tx
      .update(tasks)
      .set(takenBy(context.actor, roles, row))
      .where(eq(tasks.id, id))
    await addEvent(tx, context, id, { kind: "taken" })
  })
}

export async function handBackTask(
  context: Context,
  id: string,
  input: unknown
): Promise<void> {
  const { message } = parseInput(handBackInput, input)
  const { actor } = context
  await change(context, id, async (tx, row, roles) => {
    if (!canHandBack(row, roles)) throw new Refusal("not_allowed")
    // If someone joins or leaves, it was given for all of HR.
    const team = row.team ?? (row.project?.kind ? "hr" : null)
    await tx
      .update(tasks)
      .set({
        assigneeId: team === null ? row.giverId : null,
        team,
        status: "todo",
        ...(row.team === null && { needsCheck: false }),
      })
      .where(eq(tasks.id, id))
    // They still know how it ends.
    if (row.team === null) await addFollowers(tx, id, [actor.employeeId!])
    await addEvent(tx, context, id, { kind: "handed_back", message })
    if (row.priority === "urgent") {
      await emailUrgentTask(tx, context.today, actor, id, "handed back")
    }
  })
}

function eventOf(
  from: TaskStatus,
  to: TaskStatus,
  isSentBack: boolean
): TaskEventKind {
  if (isSentBack) return "sent_back"
  if (to === "done" || to === "cancelled") return to
  if (to === "to_check") return "sent_to_check"
  if (isClosed(from)) return "reopened"
  return to === "in_progress" ? "started" : "stopped"
}

export async function moveTask(
  context: Context,
  id: string,
  input: unknown
): Promise<void> {
  const { status, message } = parseInput(moveInput, input)
  await change(context, id, async (tx, row, roles) => {
    if (!roles.works && !roles.gives) throw new Refusal("not_allowed")
    if (!movesOf(row, roles).includes(status)) {
      throw new Refusal("already_decided")
    }
    const isSentBack =
      row.status === "to_check" && !roles.works && !isClosed(status)
    if (isSentBack && !message) throw new Refusal("reason_needed", ["message"])
    await tx
      .update(tasks)
      .set({
        status,
        closedAt: isClosed(status) ? new Date() : null,
        // Whoever starts on something for the team takes it.
        ...(roles.canTake &&
          status !== "cancelled" &&
          takenBy(context.actor, roles, row)),
      })
      .where(eq(tasks.id, id))
    await addEvent(tx, context, id, {
      kind: eventOf(row.status, status, isSentBack),
      message,
    })
    if (status === "done") {
      await repeatTask(tx, context.actor, context.today, id, row.isGiverGone)
    }
  })
}

/** Everyone who takes part in a task can write. Whoever is named follows it. */
export async function commentOnTask(
  context: Context,
  id: string,
  input: unknown
): Promise<void> {
  const { message, mentions: named } = parseInput(commentInput, input)
  const { today } = context
  await change(context, id, async (tx, row, roles) => {
    if (!canComment(roles)) throw new Refusal("not_allowed")
    const mentions = await findPeople(tx, named, today, "message")
    await addFollowers(
      tx,
      id,
      mentions.filter((one) => one !== row.assigneeId && one !== row.giverId)
    )
    await addEvent(tx, context, id, { kind: "comment", message, mentions })
  })
}

export async function unfollowTask(
  { db, actor }: Context,
  id: string
): Promise<void> {
  if (!actor.employeeId) throw new Refusal("not_found")
  const gone = await db
    .delete(taskFollowers)
    .where(
      and(
        eq(taskFollowers.taskId, id),
        eq(taskFollowers.employeeId, actor.employeeId)
      )
    )
    .returning({ id: taskFollowers.taskId })
  if (gone.length === 0) throw new Refusal("not_found")
}

function requireSteps(row: TaskRow, { works, gives }: Roles) {
  if (!works && !gives) throw new Refusal("not_allowed")
  if (isClosed(row.status)) throw new Refusal("already_decided")
}

/** Answers the number of the new step. */
export async function addTaskStep(
  context: Context,
  id: string,
  input: unknown
): Promise<number> {
  const { title } = parseInput(stepInput, input)
  return change(context, id, async (tx, row, roles) => {
    requireSteps(row, roles)
    if (row.steps.total >= mostSteps) throw new Refusal("invalid", ["title"])
    const [step] = await tx
      .insert(taskSteps)
      .values({ taskId: id, title })
      .returning({ id: taskSteps.id })
    return step.id
  })
}

/** Ticks a step, or without a change removes it. */
export async function changeTaskStep(
  context: Context,
  id: string,
  stepId: number,
  input?: unknown
): Promise<void> {
  const values = input === undefined ? null : parseInput(stepChange, input)
  const isIt = and(eq(taskSteps.id, stepId), eq(taskSteps.taskId, id))
  await change(context, id, async (tx, row, roles) => {
    requireSteps(row, roles)
    const found = values
      ? await tx.update(taskSteps).set(values).where(isIt).returning()
      : await tx.delete(taskSteps).where(isIt).returning()
    if (found.length === 0) throw new Refusal("not_found")
  })
}
