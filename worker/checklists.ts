import { and, asc, desc, eq, gt, gte, isNull, ne, or, sql } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { z } from "zod"

import {
  checklists,
  checklistTasks,
  employees,
  statusHistory,
  users,
  usualTasks,
} from "../db/schema"
import {
  checklistKinds,
  type Checklist,
  type Checklists,
  type ChecklistSummary,
  type TaskDetails,
  type WaitingTask,
} from "../shared/checklists"
import type { UserName } from "../shared/users"
import { addDays } from "../shared/leave-days"
import { requireHr, type Actor } from "./actor"
import { currentJobs, currentStatuses } from "./current"
import type { Database } from "./database"
import { log } from "./editing"
import { getHeldEquipment } from "./equipment"
import { parseInput } from "./input"
import { Refusal } from "./refusal"
import { findPerson, taskText } from "./usual-tasks"
import { nameOrNull, userName } from "./user-name"

type Context = { db: Database; actor: Actor; today: string }

/** A new person without a checklist is suggested for this long. */
const daysToStart = 14
const mostClosed = 50

const newChecklist = z.strictObject({
  person: z.string(),
  kind: z.enum(checklistKinds),
  date: z.iso.date(),
})
const newTask = z.strictObject({
  ...taskText,
  dueOn: z.iso.date(),
  person: z.string().nullable(),
})
const taskChange = newTask.partial()

const isHr = (actor: Actor) => actor.roles.includes("hr")

/** HR staff don't manage a checklist about themselves. */
const notAbout = ({ employeeId }: Actor) =>
  employeeId === null ? undefined : ne(checklists.employeeId, employeeId)

const person = { code: employees.code, fullName: employees.fullName }

function summaries(db: Database, today: string) {
  const count = (condition: ReturnType<typeof sql>) =>
    sql<number>`(select count(*)::int from ${checklistTasks}
      where ${checklistTasks.checklistId} = ${checklists.id} and ${condition})`
  return db
    .select({
      id: checklists.id,
      employee: person,
      kind: checklists.kind,
      date: checklists.date,
      done: count(sql`${checklistTasks.doneAt} is not null`),
      total: count(sql`true`),
      overdue: count(
        sql`${checklistTasks.doneAt} is null and ${checklistTasks.dueOn} < ${today}::date`
      ),
      isCancelled: sql<boolean>`${checklists.cancelledAt} is not null`,
    })
    .from(checklists)
    .innerJoin(employees, eq(employees.id, checklists.employeeId))
}

const isOpen = ({ done, total, isCancelled }: ChecklistSummary) =>
  !isCancelled && done < total

export async function listChecklists({
  db,
  actor,
  today,
}: Context): Promise<Checklists> {
  requireHr(actor)
  const all = await summaries(db, today)
    .where(notAbout(actor))
    .orderBy(desc(checklists.date), asc(employees.number))
  return {
    open: all.filter(isOpen).reverse(),
    closed: all.filter((one) => !isOpen(one)).slice(0, mostClosed),
    notStarted: await findNotStarted(db, actor, today),
  }
}

async function findNotStarted(
  db: Database,
  actor: Actor,
  today: string
): Promise<Checklists["notStarted"]> {
  const without = (kind: (typeof checklistKinds)[number]) =>
    and(
      actor.employeeId ? ne(employees.id, actor.employeeId) : undefined,
      sql`not exists (select 1 from ${checklists}
        where ${checklists.employeeId} = ${employees.id}
          and ${checklists.kind} = ${kind}
          and ${checklists.cancelledAt} is null)`
    )
  const joining = await db
    .select({ employee: person, date: employees.joiningDate })
    .from(employees)
    .where(
      and(
        gte(employees.joiningDate, addDays(today, -daysToStart)),
        without("joining")
      )
    )
    .orderBy(asc(employees.joiningDate))
  const leaving = await db
    .select({ employee: person, leftFrom: statusHistory.effectiveFrom })
    .from(statusHistory)
    .innerJoin(employees, eq(employees.id, statusHistory.employeeId))
    .where(
      and(
        eq(statusHistory.status, "left"),
        gt(statusHistory.effectiveFrom, today),
        without("leaving")
      )
    )
    .orderBy(asc(statusHistory.effectiveFrom))
  return [
    ...joining.map((entry) => ({ ...entry, kind: "joining" as const })),
    // The status "Left" starts on the day after the last one.
    ...leaving.map(({ employee, leftFrom }) => ({
      employee,
      kind: "leaving" as const,
      date: addDays(leftFrom, -1),
    })),
  ]
}

const doer = alias(employees, "doer")
const assignee = alias(employees, "assignee")

const taskColumns = {
  id: checklistTasks.id,
  title: checklistTasks.title,
  details: checklistTasks.details,
  dueOn: checklistTasks.dueOn,
  assignee: { code: assignee.code, fullName: assignee.fullName },
  doneAt: checklistTasks.doneAt,
  doneBy: userName(doer),
}

function toTask<
  T extends {
    doneAt: Date | null
    doneBy: UserName
  },
>({ doneAt, doneBy, ...task }: T) {
  return {
    ...task,
    doneAt: doneAt?.toISOString() ?? null,
    doneBy: nameOrNull(doneBy),
  }
}

export async function getChecklist(
  { db, actor, today }: Context,
  id: string
): Promise<Checklist> {
  requireHr(actor)
  const [checklist] = await summaries(db, today).where(
    and(eq(checklists.id, id), notAbout(actor))
  )
  if (!checklist) throw new Refusal("not_found")
  const [{ employeeId }] = await db
    .select({ employeeId: checklists.employeeId })
    .from(checklists)
    .where(eq(checklists.id, id))
  const tasks = await db
    .select(taskColumns)
    .from(checklistTasks)
    .leftJoin(assignee, eq(assignee.id, checklistTasks.assigneeId))
    .leftJoin(users, eq(users.id, checklistTasks.doneBy))
    .leftJoin(doer, eq(doer.id, users.employeeId))
    .where(eq(checklistTasks.checklistId, id))
    .orderBy(asc(checklistTasks.dueOn), asc(checklistTasks.title))
  return {
    ...checklist,
    tasks: tasks.map(toTask),
    equipment:
      checklist.kind === "leaving"
        ? await getHeldEquipment(db, employeeId)
        : [],
  }
}

/** Copies the usual tasks, and works out who does each and by when. */
export async function startChecklist(
  { db, actor, today }: Context,
  input: unknown
): Promise<string> {
  requireHr(actor)
  const { person: code, kind, date } = parseInput(newChecklist, input)

  return db.transaction(async (tx) => {
    // Locked, so that two people can't start the same checklist at once.
    const [employee] = await tx
      .select()
      .from(employees)
      .where(eq(employees.code, code))
      .for("update")
    if (!employee) throw new Refusal("invalid", ["person"])
    if (employee.id === actor.employeeId) throw new Refusal("not_allowed")

    const existing = await summaries(tx, today).where(
      and(eq(checklists.employeeId, employee.id), eq(checklists.kind, kind))
    )
    if (existing.some(isOpen)) throw new Refusal("already_pending", ["person"])

    const tasks = await tx
      .select()
      .from(usualTasks)
      .where(and(eq(usualTasks.kind, kind), eq(usualTasks.active, true)))
    if (tasks.length === 0) throw new Refusal("invalid", ["kind"])

    const working = await findWorking(
      tx,
      tasks.map(({ personId }) => personId),
      employee.id,
      today
    )
    const [{ id: checklistId }] = await tx
      .insert(checklists)
      .values({
        employeeId: employee.id,
        kind,
        date,
        startedBy: actor.userId,
      })
      .returning({ id: checklists.id })
    await tx.insert(checklistTasks).values(
      tasks.map(({ title, details, days, doer, personId }) => ({
        checklistId,
        title,
        details,
        // With short notice, nothing starts out as overdue.
        dueOn: [addDays(date, days), today].sort()[1],
        assigneeId:
          doer === "self"
            ? employee.id
            : doer === "manager"
              ? working.managerId
              : // Such as when the person from IT is the one who leaves.
                personId !== employee.id &&
                  personId &&
                  working.people.has(personId)
                ? personId
                : null,
      }))
    )
    await log(tx, actor, employee.id, "checklist.started", {
      checklistId,
      field: kind,
    })
    return checklistId
  })
}

/** Tasks of someone who has left, or of a missing manager, go to HR. */
async function findWorking(
  db: Database,
  personIds: (string | null)[],
  employeeId: string,
  today: string
) {
  const jobs = currentJobs(db, today)
  const statuses = currentStatuses(db, today)
  const [job] = await db
    .select({ managerId: jobs.managerId })
    .from(jobs)
    .where(eq(jobs.employeeId, employeeId))
  const managerId = job?.managerId ?? null
  const wanted = new Set([...personIds, managerId])
  const rows = await db
    .select({ id: statuses.employeeId })
    .from(statuses)
    .where(ne(statuses.status, "left"))
  const people = new Set(
    rows.map(({ id }) => id).filter((id) => wanted.has(id))
  )
  return {
    people,
    managerId: managerId && people.has(managerId) ? managerId : null,
  }
}

/** Locks a checklist that HR may still change. */
async function openChecklist(tx: Database, actor: Actor, id: string) {
  requireHr(actor)
  const [checklist] = await tx
    .select()
    .from(checklists)
    .where(and(eq(checklists.id, id), notAbout(actor)))
    .for("update")
  if (!checklist) throw new Refusal("not_found")
  if (checklist.cancelledAt) throw new Refusal("already_decided")
  return checklist
}

/** Tasks that aren't done yet move by the same number of days. */
export async function moveChecklist(
  { db, actor }: Context,
  id: string,
  input: unknown
): Promise<void> {
  const { date } = parseInput(newChecklist.pick({ date: true }), input)
  await db.transaction(async (tx) => {
    const checklist = await openChecklist(tx, actor, id)
    if (checklist.date === date) throw new Refusal("nothing_changed", ["date"])
    await tx.update(checklists).set({ date }).where(eq(checklists.id, id))
    await tx
      .update(checklistTasks)
      .set({
        dueOn: sql`${checklistTasks.dueOn} + (${date}::date - ${checklist.date}::date)`,
      })
      .where(
        and(eq(checklistTasks.checklistId, id), isNull(checklistTasks.doneAt))
      )
    await log(tx, actor, checklist.employeeId, "checklist.moved", {
      checklistId: id,
      field: checklist.kind,
      date,
    })
  })
}

export async function cancelChecklist(
  { db, actor }: Context,
  id: string
): Promise<void> {
  await db.transaction(async (tx) => {
    const { employeeId, kind } = await openChecklist(tx, actor, id)
    await tx
      .update(checklists)
      .set({ cancelledAt: new Date() })
      .where(eq(checklists.id, id))
    await log(tx, actor, employeeId, "checklist.cancelled", {
      checklistId: id,
      field: kind,
    })
  })
}

export async function addTask(
  { db, actor, today }: Context,
  checklistId: string,
  input: unknown
): Promise<void> {
  await db.transaction(async (tx) => {
    const { employeeId, kind } = await openChecklist(tx, actor, checklistId)
    const { person: code, ...task } = parseInput(newTask, input)
    const assigneeId = code === null ? null : await findPerson(tx, code, today)
    const [{ id: taskId }] = await tx
      .insert(checklistTasks)
      .values({ ...task, checklistId, assigneeId })
      .returning({ id: checklistTasks.id })
    await log(tx, actor, employeeId, "task.added", { taskId, field: kind })
  })
}

/** Locks the checklist too, so that a cancelled one stays as it was. */
async function openTask(tx: Database, actor: Actor, id: string) {
  const [task] = await tx
    .select({ task: checklistTasks, checklist: checklists })
    .from(checklistTasks)
    .innerJoin(checklists, eq(checklists.id, checklistTasks.checklistId))
    .where(and(eq(checklistTasks.id, id), mayDo(actor)))
    .for("update")
  if (!task) throw new Refusal("not_found")
  if (task.checklist.cancelledAt) throw new Refusal("already_decided")
  return task
}

export async function changeTask(
  { db, actor, today }: Context,
  id: string,
  input: unknown
): Promise<void> {
  requireHr(actor)
  const { person: code, ...changes } = parseInput(taskChange, input)
  await db.transaction(async (tx) => {
    const { task, checklist } = await openTask(tx, actor, id)
    await openChecklist(tx, actor, checklist.id)
    if (task.doneAt) throw new Refusal("already_decided")
    const assigneeId = code ? await findPerson(tx, code, today) : code
    const values = { ...changes, assigneeId }
    if (Object.values(values).every((value) => value === undefined)) {
      throw new Refusal("nothing_changed")
    }
    await tx.update(checklistTasks).set(values).where(eq(checklistTasks.id, id))
    await log(tx, actor, checklist.employeeId, "task.changed", {
      taskId: id,
      field: checklist.kind,
    })
  })
}

export async function removeTask(
  { db, actor }: Context,
  id: string
): Promise<void> {
  requireHr(actor)
  await db.transaction(async (tx) => {
    const { task, checklist } = await openTask(tx, actor, id)
    await openChecklist(tx, actor, checklist.id)
    if (task.doneAt) throw new Refusal("already_decided")
    await tx.delete(checklistTasks).where(eq(checklistTasks.id, id))
    await log(tx, actor, checklist.employeeId, "task.removed", {
      taskId: id,
      field: checklist.kind,
      title: task.title,
    })
  })
}

/** The person it was given to, or anyone in HR unless it is about them. */
function mayDo(actor: Actor) {
  const own = actor.employeeId
    ? eq(checklistTasks.assigneeId, actor.employeeId)
    : undefined
  const asHr = isHr(actor) ? (notAbout(actor) ?? sql`true`) : undefined
  return or(own, asHr) ?? sql`false`
}

/** What this person has to do next, the most urgent first. */
export async function listWaitingTasks({
  db,
  actor,
}: Context): Promise<WaitingTask[]> {
  const own = actor.employeeId
    ? eq(checklistTasks.assigneeId, actor.employeeId)
    : undefined
  const forHr = isHr(actor)
    ? and(isNull(checklistTasks.assigneeId), notAbout(actor))
    : undefined
  return db
    .select({
      id: checklistTasks.id,
      title: checklistTasks.title,
      dueOn: checklistTasks.dueOn,
      employee: person,
      kind: checklists.kind,
    })
    .from(checklistTasks)
    .innerJoin(checklists, eq(checklists.id, checklistTasks.checklistId))
    .innerJoin(employees, eq(employees.id, checklists.employeeId))
    .where(
      and(
        isNull(checklistTasks.doneAt),
        isNull(checklists.cancelledAt),
        or(own, forHr) ?? sql`false`
      )
    )
    .orderBy(asc(checklistTasks.dueOn), asc(checklistTasks.title))
}

export async function getTask(
  { db, actor }: Context,
  id: string
): Promise<TaskDetails> {
  const [row] = await db
    .select({
      ...taskColumns,
      employee: person,
      kind: checklists.kind,
      date: checklists.date,
      isCancelled: sql<boolean>`${checklists.cancelledAt} is not null`,
      checklistId: checklists.id,
      employeeId: checklists.employeeId,
    })
    .from(checklistTasks)
    .innerJoin(checklists, eq(checklists.id, checklistTasks.checklistId))
    .innerJoin(employees, eq(employees.id, checklists.employeeId))
    .leftJoin(assignee, eq(assignee.id, checklistTasks.assigneeId))
    .leftJoin(users, eq(users.id, checklistTasks.doneBy))
    .leftJoin(doer, eq(doer.id, users.employeeId))
    .where(and(eq(checklistTasks.id, id), mayDo(actor)))
  if (!row) throw new Refusal("not_found")

  const { checklistId, employeeId, ...task } = row
  return {
    ...toTask(task),
    ...(isHr(actor) && employeeId !== actor.employeeId && { checklistId }),
  }
}

export const finishTask = (context: Context, id: string) =>
  setDone(context, id, true)
export const reopenTask = (context: Context, id: string) =>
  setDone(context, id, false)

async function setDone(
  { db, actor }: Context,
  id: string,
  isDone: boolean
): Promise<void> {
  await db.transaction(async (tx) => {
    const { task, checklist } = await openTask(tx, actor, id)
    if ((task.doneAt !== null) === isDone) throw new Refusal("already_decided")
    await tx
      .update(checklistTasks)
      .set({
        doneAt: isDone ? new Date() : null,
        doneBy: isDone ? actor.userId : null,
      })
      .where(eq(checklistTasks.id, id))
    await log(
      tx,
      actor,
      checklist.employeeId,
      isDone ? "task.done" : "task.reopened",
      { taskId: id, field: checklist.kind }
    )
  })
}
