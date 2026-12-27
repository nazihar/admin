import { and, eq, inArray, ne, sql } from "drizzle-orm"
import { z } from "zod"

import {
  employees,
  taskEvents,
  taskFollowers,
  tasks,
  taskSteps,
  taskViews,
} from "../db/schema"
import {
  isClosed,
  longestComment,
  longestText,
  longestTitle,
  mostSteps,
  movesFor,
  taskPriorities,
  taskStatuses,
  taskTeams,
  type TaskEventKind,
  type TaskStatus,
} from "../shared/tasks"
import type { Actor } from "./actor"
import { currentJobs, currentStatuses } from "./current"
import type { Database } from "./database"
import { parseInput } from "./input"
import { Refusal } from "./refusal"
import {
  canHandBack,
  findTask,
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
  dueOn: z.iso.date().nullable(),
  priority: z.enum(taskPriorities),
  needsCheck: z.boolean(),
  isPrivate: z.boolean(),
  followers: codes,
}
const newTask = z.strictObject({
  ...editable,
  ...who,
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
const stepInput = z.strictObject({ title })
const stepChange = z.strictObject({ isDone: z.boolean() })

/** Finds people who work here now. Naming anyone else is refused. */
async function findPeople(
  db: Database,
  wanted: string[],
  today: string,
  field: string
): Promise<string[]> {
  const unique = [...new Set(wanted)]
  if (unique.length === 0) return []
  const statuses = currentStatuses(db, today)
  const people = await db
    .select({ id: employees.id })
    .from(employees)
    .innerJoin(statuses, eq(statuses.employeeId, employees.id))
    .where(and(inArray(employees.code, unique), ne(statuses.status, "left")))
  if (people.length !== unique.length) throw new Refusal("invalid", [field])
  return people.map(({ id }) => id)
}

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

/** Whoever did something has also seen the task. */
async function addEvent(
  tx: Database,
  actor: Actor,
  taskId: string,
  event: Event
): Promise<void> {
  await tx.insert(taskEvents).values({ ...event, taskId, userId: actor.userId })
  await markSeen(tx, actor, taskId)
}

const markSeen = (db: Database, { userId }: Actor, taskId: string) =>
  db
    .insert(taskViews)
    .values({ taskId, userId })
    .onConflictDoUpdate({
      target: [taskViews.taskId, taskViews.userId],
      set: { seenAt: sql`now()` },
    })

export async function markTaskSeen(
  context: Context,
  id: string
): Promise<void> {
  await findTask(context, id)
  await markSeen(context.db, context.actor, id)
}

/** Locks the task, so that two people can't change it at once. */
async function change(
  context: Context,
  id: string,
  work: (tx: Database, row: TaskRow, roles: Roles) => Promise<void>
): Promise<void> {
  await context.db.transaction(async (tx) => {
    await tx
      .select({ id: tasks.id })
      .from(tasks)
      .where(eq(tasks.id, id))
      .for("update")
    const { row, roles } = await findTask({ ...context, db: tx }, id)
    await work(tx, row, roles)
  })
}

export async function addTask(
  { db, actor, today }: Context,
  input: unknown
): Promise<string> {
  const { person, team, steps, followers, ...values } = parseInput(
    newTask,
    input
  )
  return db.transaction(async (tx) => {
    const forWhom = await findWho(tx, { person, team }, today)
    const isOwn = isOwnTask(actor, forWhom.assigneeId ?? null)
    const [{ id }] = await tx
      .insert(tasks)
      .values({
        ...values,
        ...forWhom,
        givenBy: actor.userId,
        // Nobody checks their own work, and only an own task can be private.
        needsCheck: values.needsCheck && !isOwn,
        isPrivate: values.isPrivate && isOwn,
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
    await addEvent(tx, actor, id, { kind: "created" })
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
    const isOwn = isOwnTask(actor, row.assigneeId)
    if (wanted.isPrivate && !isOwn) throw new Refusal("invalid", ["isPrivate"])
    if (wanted.needsCheck && isOwn) throw new Refusal("invalid", ["needsCheck"])

    const [before] = await tx.select().from(tasks).where(eq(tasks.id, id))
    const changed = Object.entries(wanted).flatMap(([field, value]) =>
      value !== undefined && value !== before[field as keyof typeof wanted]
        ? [field]
        : []
    )
    if (followers) {
      const people = await findPeople(tx, followers, today, "followers")
      const earlier = await tx
        .select({ id: taskFollowers.employeeId })
        .from(taskFollowers)
        .where(eq(taskFollowers.taskId, id))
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
      })
      .where(eq(tasks.id, id))
    await addEvent(tx, actor, id, { kind: "changed", changed })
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
    await addEvent(tx, actor, id, { kind: "assigned", ...forWhom })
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

/** Someone in HR or IT becomes the one who does it. */
export async function takeTask(context: Context, id: string): Promise<void> {
  await change(context, id, async (tx, _, roles) => {
    if (!roles.canTake) {
      throw new Refusal(roles.follows ? "already_decided" : "not_allowed")
    }
    await tx
      .update(tasks)
      .set({ assigneeId: context.actor.employeeId })
      .where(eq(tasks.id, id))
    await addEvent(tx, context.actor, id, { kind: "taken" })
  })
}

export async function handBackTask(
  context: Context,
  id: string,
  input: unknown
): Promise<void> {
  const { message } = parseInput(handBackInput, input)
  const { actor, today } = context
  await change(context, id, async (tx, row, roles) => {
    if (!canHandBack(row, roles)) throw new Refusal("not_allowed")
    if (row.team === null) {
      const statuses = currentStatuses(tx, today)
      const [giver] = await tx
        .select({ status: statuses.status })
        .from(statuses)
        .where(eq(statuses.employeeId, row.giverId!))
      if (giver?.status === "left") throw new Refusal("not_allowed")
    }
    await tx
      .update(tasks)
      .set({
        assigneeId: row.team === null ? row.giverId : null,
        status: "todo",
        ...(row.team === null && { needsCheck: false }),
      })
      .where(eq(tasks.id, id))
    // They still know how it ends.
    if (row.team === null) await addFollowers(tx, id, [actor.employeeId!])
    await addEvent(tx, actor, id, { kind: "handed_back", message })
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
    if (!movesFor(row, roles).includes(status)) {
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
          status !== "cancelled" && { assigneeId: context.actor.employeeId }),
      })
      .where(eq(tasks.id, id))
    await addEvent(tx, context.actor, id, {
      kind: eventOf(row.status, status, isSentBack),
      message,
    })
  })
}

/** Everyone who sees a task can write. Whoever is named follows it. */
export async function commentOnTask(
  context: Context,
  id: string,
  input: unknown
): Promise<void> {
  const { message, mentions: named } = parseInput(commentInput, input)
  const { actor, today } = context
  await change(context, id, async (tx, row) => {
    const mentions = await findPeople(tx, named, today, "message")
    await addFollowers(
      tx,
      id,
      mentions.filter((one) => one !== row.assigneeId && one !== row.giverId)
    )
    await addEvent(tx, actor, id, { kind: "comment", message, mentions })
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

export async function addTaskStep(
  context: Context,
  id: string,
  input: unknown
): Promise<void> {
  const { title } = parseInput(stepInput, input)
  await change(context, id, async (tx, row, roles) => {
    requireSteps(row, roles)
    if (row.steps.total >= mostSteps) throw new Refusal("invalid", ["title"])
    await tx.insert(taskSteps).values({ taskId: id, title })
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
