import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  ne,
  not,
  notInArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { z } from "zod"

import {
  employees,
  holidays,
  officeSettings,
  projectMembers,
  projects,
  taskEvents,
  taskFollowers,
  tasks,
  taskSteps,
  taskViews,
  users,
} from "../db/schema"
import {
  isClosed,
  movesFor,
  type TaskDay,
  type TaskDetails,
  type OwnTasks,
  type TaskLists,
  type TaskPart,
  type TaskSummary,
  type TaskTeam,
  type TeamTasks,
} from "../shared/tasks"
import type { Actor } from "./actor"
import { currentJobs, currentStatuses } from "./current"
import type { Database } from "./database"
import { worksForIt } from "./has-role"
import { parseInput } from "./input"
import { findAway } from "./leave-calendar"
import { Refusal } from "./refusal"
import { userName } from "./user-name"

// Who sees a task, and what they may do with it. The changes themselves are in
// worker/task-changes.ts. A task is seen by whoever gave it, whoever does it,
// the people who follow it, and the manager of whoever does it unless it is
// private. In a project, the owner and the members see it too, and everyone
// can read it if the project is open. Nobody else learns that it exists, not
// even HR or admins. When someone joins or leaves, all of HR owns the project,
// except that person, and the managers of whoever does a task don't see it.

export type Context = { db: Database; actor: Actor; today: string }

const closedShown = 100
const daysOfClosedInTeam = 30

const assignee = alias(employees, "task_assignee")
const giverPerson = alias(employees, "task_giver")

/** The teams whose tasks this person can take. */
export async function teamsOf({
  db,
  actor,
  today,
}: Context): Promise<TaskTeam[]> {
  // Whoever takes a task becomes responsible for it, as an employee.
  if (!actor.employeeId) return []
  return [
    ...(actor.roles.includes("hr") ? (["hr"] as const) : []),
    ...((await worksForIt(db, actor, today)) ? (["it"] as const) : []),
  ]
}

const follows = (actor: Actor): SQL<boolean> =>
  actor.employeeId
    ? sql<boolean>`exists (select 1 from ${taskFollowers}
        where ${taskFollowers.taskId} = ${tasks.id}
          and ${taskFollowers.employeeId} = ${actor.employeeId})`
    : sql<boolean>`false`

/** For a query with projects, about someone who joins or leaves. */
const isAboutOther = (actor: Actor): SQL<boolean> =>
  sql<boolean>`(${projects.aboutId} is not null
    and ${projects.aboutId} is distinct from ${actor.employeeId}::uuid)`

/**
 * For a query with projects. Whoever owns one works on it too. If someone
 * joins or leaves, that is everyone in HR except that person.
 */
export const isInProject = (actor: Actor): SQL<boolean> =>
  sql<boolean>`(case when ${projects.kind} is null
    then ${worksOnProject(actor)}
    else ${actor.roles.includes("hr") ? isAboutOther(actor) : sql`false`} end)`

const worksOnProject = (actor: Actor) =>
  actor.employeeId
    ? sql<boolean>`(${projects.ownerId} = ${actor.employeeId}
        or exists (select 1 from ${projectMembers}
          where ${projectMembers.projectId} = ${projects.id}
            and ${projectMembers.employeeId} = ${actor.employeeId}))`
    : sql<boolean>`false`

/**
 * The last thing that others did and this person hasn't seen, if it concerns
 * them. That someone started, or that a detail changed, is no news for whoever
 * only follows it or gave it.
 */
const newsFor = (actor: Actor) => {
  const own = sql`${actor.employeeId}::uuid`
  return sql<TaskSummary["news"]>`(
    select case when ${own} = any(${taskEvents.mentions}) then 'mentioned'
      else ${taskEvents.kind}::text end
    from ${taskEvents}
    where ${taskEvents.taskId} = ${tasks.id}
      and ${taskEvents.userId} <> ${actor.userId}
      and ${taskEvents.id} > coalesce((
        select ${taskViews.seenEvent} from ${taskViews}
        where ${taskViews.taskId} = ${tasks.id}
          and ${taskViews.userId} = ${actor.userId}
      ), 0)
      and (${own} = any(${taskEvents.mentions})
        or (${tasks.assigneeId} = ${own}
          and ${taskEvents.kind} not in ('started', 'stopped', 'taken', 'repeated')
          and not (${tasks.status} in ('done', 'cancelled')
            and ${taskEvents.kind} in ('created', 'assigned', 'handed_over')))
        or (${tasks.givenBy} = ${actor.userId}
          and ${taskEvents.kind} in ('comment', 'sent_to_check', 'handed_back', 'done', 'reopened', 'cancelled'))
        or (${follows(actor)}
          and ${taskEvents.kind} in ('created', 'assigned', 'handed_over', 'comment', 'done', 'reopened', 'cancelled')))
    order by ${taskEvents.id} desc
    limit 1
  )`
}

const countSteps = (condition: SQL) =>
  sql<number>`(select count(*)::int from ${taskSteps}
    where ${taskSteps.taskId} = ${tasks.id} and ${condition})`

function rowsOf({ db, actor, today }: Context) {
  const jobs = currentJobs(db, today)
  const statuses = currentStatuses(db, today)
  return {
    managerId: jobs.managerId,
    query: db
      .select({
        id: tasks.id,
        title: tasks.title,
        status: tasks.status,
        priority: tasks.priority,
        dueOn: tasks.dueOn,
        assigneeId: tasks.assigneeId,
        assignee: { code: assignee.code, fullName: assignee.fullName },
        managerId: jobs.managerId,
        team: tasks.team,
        givenBy: tasks.givenBy,
        giverId: users.employeeId,
        giver: userName(giverPerson),
        /** They can't sign in anymore, so nobody waits for them. */
        isGiverGone: sql<boolean>`(${users.disabledAt} is not null
          or coalesce(${statuses.status} = 'left', false))`,
        needsCheck: tasks.needsCheck,
        isPrivate: tasks.isPrivate,
        repeats: tasks.repeats,
        steps: {
          done: countSteps(sql`${taskSteps.isDone}`),
          total: countSteps(sql`true`),
        },
        closedAt: tasks.closedAt,
        news: newsFor(actor),
        follows: follows(actor),
        project: {
          id: projects.id,
          name: projects.name,
          ownerId: projects.ownerId,
          isOpen: projects.isOpen,
          kind: projects.kind,
          aboutId: projects.aboutId,
        },
        isInProject: sql<boolean>`coalesce(${isInProject(actor)}, false)`,
      })
      .from(tasks)
      .leftJoin(projects, eq(projects.id, tasks.projectId))
      .innerJoin(users, eq(users.id, tasks.givenBy))
      .leftJoin(giverPerson, eq(giverPerson.id, users.employeeId))
      .leftJoin(statuses, eq(statuses.employeeId, users.employeeId))
      .leftJoin(assignee, eq(assignee.id, tasks.assigneeId))
      .leftJoin(jobs, eq(jobs.employeeId, tasks.assigneeId))
      .$dynamic(),
  }
}

export type TaskRow = Awaited<ReturnType<typeof rowsOf>["query"]>[number]

export type Roles = TaskPart & {
  isMine: boolean
  canTake: boolean
  isManager: boolean
  follows: boolean
  isInProject: boolean
  /** Its project is open to everyone, who can only read it. */
  canRead: boolean
}

/** What this person has to do with a task. */
export function rolesIn(
  actor: Actor,
  teams: TaskTeam[],
  task: Pick<
    TaskRow,
    | "assigneeId"
    | "team"
    | "status"
    | "givenBy"
    | "managerId"
    | "isPrivate"
    | "follows"
    | "project"
    | "isInProject"
  >
): Roles {
  const own = actor.employeeId
  const isMine = own !== null && task.assigneeId === own
  // HR and IT don't handle their own joining or leaving.
  const isAboutThem = own !== null && task.project?.aboutId === own
  const isOurs = task.team !== null && teams.includes(task.team) && !isAboutThem
  const canTake = isOurs && task.assigneeId === null && !isClosed(task.status)
  const works = isMine || canTake
  // Whoever starts those tasks gives them for HR, and may leave HR later.
  const isGiver =
    task.givenBy === actor.userId && (!task.project?.kind || task.isInProject)
  const isOwner = task.project?.kind
    ? task.isInProject
    : own !== null && task.project?.ownerId === own
  return {
    works,
    isGiver,
    gives: isGiver || isOwner,
    isMine,
    canTake,
    isManager:
      own !== null &&
      task.managerId === own &&
      !task.isPrivate &&
      !task.project?.kind,
    // The team still sees what one of them took.
    follows: task.follows || isOurs,
    isInProject: task.isInProject,
    canRead: task.project?.isOpen ?? false,
  }
}

/** Whether whoever gave it still can check the result. */
const isChecked = ({ needsCheck, isGiverGone }: TaskRow) =>
  needsCheck && !isGiverGone

export const movesOf = (row: TaskRow, roles: Roles) =>
  movesFor({ status: row.status, needsCheck: isChecked(row) }, roles)

function toSummary(row: TaskRow, roles: Roles): TaskSummary {
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    priority: row.priority,
    dueOn: row.dueOn,
    assignee: row.assignee,
    team: row.team,
    giver: row.giver,
    needsCheck: isChecked(row),
    isPrivate: row.isPrivate,
    repeats: row.repeats,
    steps: row.steps,
    closedAt: row.closedAt?.toISOString() ?? null,
    news: row.news,
    project: row.project && {
      id: row.project.id,
      name: row.project.name,
      canOpen: roles.isInProject || roles.canRead,
    },
    isMine: roles.isMine,
    isGiver: roles.isGiver,
    canTake: roles.canTake,
    moves: movesOf(row, roles),
  }
}

const isOpen = notInArray(tasks.status, ["done", "cancelled"])
const isFinished = inArray(tasks.status, ["done", "cancelled"])

/** For a query with projects: what someone gave, unless it was for HR. */
const gave = (actor: Actor) =>
  and(
    eq(tasks.givenBy, actor.userId),
    or(isNull(projects.kind), isInProject(actor))
  )

/** What is most urgent first. Tasks without a date come after the others. */
const byDate = [
  sql`${tasks.dueOn} asc nulls last`,
  desc(tasks.priority),
  asc(tasks.createdAt),
]

const waitsForTeam = (actor: Actor, teams: TaskTeam[]) =>
  teams.length > 0
    ? and(
        isNull(tasks.assigneeId),
        inArray(tasks.team, teams),
        isOpen,
        or(isNull(projects.aboutId), isAboutOther(actor))
      )
    : undefined

/** Everything open, and what was closed last. */
export async function listTasks(
  context: Context,
  isAll = false
): Promise<OwnTasks> {
  const { actor } = context
  const teams = await teamsOf(context)
  const isTheirs = or(
    gave(actor),
    actor.employeeId ? eq(tasks.assigneeId, actor.employeeId) : undefined,
    follows(actor),
    waitsForTeam(actor, teams)
  )
  const open = await rowsOf(context)
    .query.where(and(isOpen, isTheirs))
    .orderBy(...byDate)
  const query = rowsOf(context)
    .query.where(and(isFinished, isTheirs))
    .orderBy(desc(tasks.closedAt))
  // One more than is shown tells whether there are older ones.
  const closed = await (isAll ? query : query.limit(closedShown + 1))
  const shown = isAll ? closed : closed.slice(0, closedShown)

  const lists: TaskLists = { mine: [], given: [], following: [] }
  for (const row of [...open, ...shown]) {
    const roles = rolesIn(actor, teams, row)
    const list = roles.works ? "mine" : roles.isGiver ? "given" : "following"
    lists[list].push(toSummary(row, roles))
  }
  return { ...lists, hasOlder: shown.length < closed.length }
}

/** For the bell and the home page: news, what is due, and what to check. */
export async function listWaitingTasks(
  context: Context
): Promise<TaskSummary[]> {
  const { db, actor, today } = context
  const teams = await teamsOf(context)
  const isDue = actor.employeeId
    ? and(
        eq(tasks.assigneeId, actor.employeeId),
        inArray(tasks.status, ["todo", "in_progress"]),
        sql`${tasks.dueOn} <= ${today}::date`
      )
    : undefined
  // Nothing, for whoever is in no team.
  const waitsForUs = waitsForTeam(actor, teams)
  const isToCheck = and(gave(actor), eq(tasks.status, "to_check"))
  const concerns = db
    .select({ id: taskEvents.taskId })
    .from(taskEvents)
    .where(
      actor.employeeId
        ? sql`${actor.employeeId}::uuid = any(${taskEvents.mentions})`
        : sql`false`
    )
  const rows = await rowsOf(context)
    .query.where(
      or(
        isDue,
        isToCheck,
        waitsForUs &&
          and(
            waitsForUs,
            // Everything for someone who joins or leaves starts at once, so
            // each task only counts from its day on.
            or(
              isNull(projects.kind),
              isNull(tasks.dueOn),
              sql`${tasks.dueOn} <= ${today}::date`
            )
          ),
        and(
          or(
            gave(actor),
            actor.employeeId
              ? eq(tasks.assigneeId, actor.employeeId)
              : undefined,
            follows(actor),
            inArray(tasks.id, concerns)
          ),
          sql`${newsFor(actor)} is not null`
        )
      )
    )
    .orderBy(...byDate)
  // Someone named in a comment may have stopped following it since.
  return rows.flatMap((row) => {
    const roles = rolesIn(actor, teams, row)
    return sees(roles) ? [toSummary(row, roles)] : []
  })
}

/** The tasks of one project, for someone who sees the project. */
export async function listProjectTasks(
  context: Context,
  projectId: string
): Promise<TaskSummary[]> {
  const teams = await teamsOf(context)
  const rows = await rowsOf(context)
    .query.where(eq(tasks.projectId, projectId))
    .orderBy(...byDate)
  return rows.map((row) => toSummary(row, rolesIn(context.actor, teams, row)))
}

/** What the people who report to someone have to do, without private tasks. */
export async function listTeamTasks(
  context: Context,
  isAll = false
): Promise<TeamTasks> {
  const { db, actor, today } = context
  if (!actor.employeeId) throw new Refusal("not_allowed")
  const jobs = currentJobs(db, today)
  const statuses = currentStatuses(db, today)
  const people = await db
    .select({ code: employees.code, fullName: employees.fullName })
    .from(jobs)
    .innerJoin(employees, eq(employees.id, jobs.employeeId))
    .innerJoin(statuses, eq(statuses.employeeId, jobs.employeeId))
    .where(
      and(eq(jobs.managerId, actor.employeeId), ne(statuses.status, "left"))
    )
    .orderBy(asc(employees.fullName))

  const isRecent = gte(
    tasks.closedAt,
    sql`now() - make_interval(days => ${daysOfClosedInTeam})`
  )
  const teams = await teamsOf(context)
  const { query, managerId } = rowsOf(context)
  const rows = await query
    .where(
      and(
        eq(managerId, actor.employeeId),
        eq(tasks.isPrivate, false),
        isNull(projects.kind),
        isAll ? undefined : or(isOpen, isRecent)
      )
    )
    .orderBy(...byDate)
  const older = isAll
    ? []
    : await db
        .select({ id: tasks.id })
        .from(tasks)
        .innerJoin(jobs, eq(jobs.employeeId, tasks.assigneeId))
        .leftJoin(projects, eq(projects.id, tasks.projectId))
        .where(
          and(
            eq(jobs.managerId, actor.employeeId),
            eq(tasks.isPrivate, false),
            isNull(projects.kind),
            isFinished,
            not(isRecent)
          )
        )
        .limit(1)
  return {
    people,
    tasks: rows.map((row) => toSummary(row, rolesIn(actor, teams, row))),
    hasOlder: older.length > 0,
  }
}

/** Everyone who has to do with a task, and can write on it. */
const takesPart = (roles: Roles) =>
  roles.works ||
  roles.gives ||
  roles.isManager ||
  roles.follows ||
  roles.isInProject

const sees = (roles: Roles) => takesPart(roles) || roles.canRead

/** Refuses as if the task didn't exist when this person may not see it. */
export async function findTask(
  context: Context,
  id: string
): Promise<{ row: TaskRow; roles: Roles }> {
  const [row] = await rowsOf(context).query.where(eq(tasks.id, id))
  if (!row) throw new Refusal("not_found")
  const roles = rolesIn(context.actor, await teamsOf(context), row)
  if (!sees(roles)) throw new Refusal("not_found")
  return { row, roles }
}

export const canComment = takesPart

/** Handed back, it returns to the team, or else to whoever gave it. */
export const canHandBack = (row: TaskRow, { isMine, isGiver }: Roles) =>
  isMine &&
  !isGiver &&
  !isClosed(row.status) &&
  (row.team !== null ||
    Boolean(row.project?.kind) ||
    (row.giverId !== null && !row.isGiverGone))

export function whomCanAssign(
  row: TaskRow,
  { gives, isManager }: Roles
): TaskDetails["canAssign"] {
  if (isClosed(row.status)) return null
  return gives ? "anyone" : isManager ? "team" : null
}

export async function getTask(
  context: Context,
  id: string
): Promise<TaskDetails> {
  const { db } = context
  const { row, roles } = await findTask(context, id)
  const [more] = await db
    .select({ details: tasks.details, createdAt: tasks.createdAt })
    .from(tasks)
    .where(eq(tasks.id, id))
  const steps = await db
    .select({
      id: taskSteps.id,
      title: taskSteps.title,
      isDone: taskSteps.isDone,
    })
    .from(taskSteps)
    .where(eq(taskSteps.taskId, id))
    .orderBy(asc(taskSteps.id))
  const followers = await db
    .select({ code: employees.code, fullName: employees.fullName })
    .from(taskFollowers)
    .innerJoin(employees, eq(employees.id, taskFollowers.employeeId))
    .where(eq(taskFollowers.taskId, id))
    .orderBy(asc(employees.fullName))
  const events = await db
    .select({
      id: taskEvents.id,
      kind: taskEvents.kind,
      at: taskEvents.at,
      by: userName(employees),
      message: taskEvents.message,
      changed: taskEvents.changed,
      assignee: { code: assignee.code, fullName: assignee.fullName },
      team: taskEvents.team,
    })
    .from(taskEvents)
    .innerJoin(users, eq(users.id, taskEvents.userId))
    .leftJoin(employees, eq(employees.id, users.employeeId))
    .leftJoin(assignee, eq(assignee.id, taskEvents.assigneeId))
    .where(eq(taskEvents.taskId, id))
    .orderBy(asc(taskEvents.id))

  const isOpenNow = !isClosed(row.status)
  return {
    ...toSummary(row, roles),
    details: more.details,
    createdAt: more.createdAt.toISOString(),
    steps,
    followers,
    events: events.map((event) => ({ ...event, at: event.at.toISOString() })),
    canEdit: roles.gives && isOpenNow,
    canChangeSteps: (roles.works || roles.gives) && isOpenNow,
    canAssign: whomCanAssign(row, roles),
    canHandBack: canHandBack(row, roles),
    canComment: canComment(roles),
    canUnfollow: row.follows,
  }
}

const dayInput = z.strictObject({ person: z.string(), date: z.iso.date() })

/**
 * Whether a day suits someone. Leave is only told to those who also see it on
 * the leave calendar.
 */
export async function checkTaskDay(
  { db, actor, today }: Context,
  input: unknown
): Promise<TaskDay> {
  const { person, date } = parseInput(dayInput, input)
  const [{ weekend }] = await db
    .select({ weekend: officeSettings.weekend })
    .from(officeSettings)
  const [holiday] = await db
    .select({ name: holidays.name })
    .from(holidays)
    .where(eq(holidays.date, date))
  const away = await findAway(db, actor, today, date, date)
  const isWeekend = weekend.includes(new Date(`${date}T00:00:00Z`).getUTCDay())
  return {
    dayOff: holiday?.name ?? (isWeekend ? "Weekend" : null),
    isAway: away.some(
      ({ employee, isWaiting }) => employee.code === person && !isWaiting
    ),
  }
}
