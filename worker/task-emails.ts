import {
  and,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lte,
  ne,
  not,
  notLike,
  or,
  sql,
} from "drizzle-orm"
import { z } from "zod"

import {
  emails,
  employees,
  holidays,
  officeSettings,
  taskEvents,
  tasks,
  taskViews,
  users,
} from "../db/schema"
import { addDays, workingDates } from "../shared/leave-days"
import { isClosed, type TaskEmails, type TaskTeam } from "../shared/tasks"
import { officeToday } from "../shared/today"
import type { Actor } from "./actor"
import { isAwayOn } from "./approvers"
import { currentStatuses } from "./current"
import type { Database } from "./database"
import { nameOfActor, saveFor } from "./emails"
import { doesItWork, hasRole } from "./has-role"
import { parseInput } from "./input"
import type { Context } from "./tasks"
import { userName } from "./user-name"

// Emails about tasks, as few as possible: at once only for an urgent task, and
// otherwise one in the morning for each person, if there is something to tell.
// They say who and how many, never what a task is about.

/** Logins and leave need the rest of the 100 free emails a day. */
const mostTaskEmails = 30
/** Leaves room for urgent tasks later that day. */
const mostSummaries = 25
/** After a long leave, only the last days still matter. */
const daysBack = 14

const day = 24 * 60 * 60 * 1000

/** The email service counts days in UTC. */
const taskEmailsToday = (db: Database) =>
  db.$count(
    emails,
    and(
      eq(emails.kind, "task"),
      gte(emails.createdAt, new Date(Math.floor(Date.now() / day) * day))
    )
  )

/** Tells whoever has to do it, or the whole team while nobody took it. */
export async function emailUrgentTask(
  db: Database,
  today: string,
  actor: Actor,
  taskId: string
): Promise<void> {
  const [task] = await db
    .select({ assigneeId: tasks.assigneeId, team: tasks.team })
    .from(tasks)
    .where(eq(tasks.id, taskId))
  if ((await taskEmailsToday(db)) >= mostTaskEmails) return

  const path = `/tasks/${taskId}`
  const isForThem = task.assigneeId
    ? eq(users.employeeId, task.assigneeId)
    : task.team === "it"
      ? await doesItWork(db, today)
      : hasRole(db, "hr")
  const name = await nameOfActor(db, actor)
  await saveFor(
    db,
    today,
    and(
      isForThem,
      ne(users.id, actor.userId),
      // Changing the priority back and forth doesn't send it again.
      sql`not exists (
        select 1 from ${emails}
        where ${emails.userId} = ${users.id}
          and ${emails.kind} = 'task'
          and ${emails.path} = ${path}
          and ${emails.createdAt} > now() - interval '1 day'
      )`
    ),
    {
      kind: "task",
      subject: `${name} has an urgent task for you`,
      text: `${name} gave ${task.assigneeId ? "you" : `everyone in ${task.team?.toUpperCase()}`} an urgent task. Open it to see what has to be done.`,
      button: "Open the task",
      path,
    }
  )
}

/** What a morning email counts, with the names of whoever it came from. */
type News = {
  due: number
  overdue: number
  fresh: string[]
  toCheck: string[]
  sentBack: string[]
  named: string[]
}

const count = (many: number) => `${many} ${many === 1 ? "task" : "tasks"}`

function listNames(all: string[]): string {
  const names = [...new Set(all)]
  if (names.length > 3) return `${names.length} people`
  return names.length === 1
    ? names[0]
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
}

/** One sentence for each kind of news, the most pressing first. */
function sentencesFor(news: News): string[] {
  const { due, overdue, fresh, toCheck, sentBack, named } = news
  const sentences: string[] = []
  if (overdue > 0) {
    sentences.push(`${count(overdue)} ${overdue === 1 ? "is" : "are"} overdue`)
  }
  if (due > 0) {
    sentences.push(`${count(due)} ${due === 1 ? "is" : "are"} due today`)
  }
  if (sentBack.length > 0) {
    sentences.push(
      `${listNames(sentBack)} sent ${count(sentBack.length)} back to you`
    )
  }
  if (fresh.length > 0) {
    sentences.push(`${listNames(fresh)} gave you ${count(fresh.length)}`)
  }
  if (toCheck.length > 0) {
    sentences.push(
      `${count(toCheck.length)} from ${listNames(toCheck)} ${toCheck.length === 1 ? "waits" : "wait"} for your check`
    )
  }
  if (named.length > 0) {
    sentences.push(`${listNames(named)} named you in a comment`)
  }
  return sentences
}

/** One email in the morning of a working day, only if there is something. */
export async function emailTaskSummaries(
  db: Database,
  today: string,
  now = new Date()
): Promise<void> {
  const [{ weekend }] = await db
    .select({ weekend: officeSettings.weekend })
    .from(officeSettings)
  const [holiday] = await db
    .select({ date: holidays.date })
    .from(holidays)
    .where(eq(holidays.date, today))
  const office = { weekend, holidays: new Set(holiday ? [today] : []) }
  if (workingDates(today, today, office).length === 0) return

  const people = await findReaders(db, today)
  if (people.length === 0) return
  const oldest = new Date(now.getTime() - daysBack * day)
  const sinceFor = (person: Reader) =>
    [person.summedAt ?? new Date(now.getTime() - day), oldest].reduce(
      (one, other) => (one > other ? one : other)
    )

  const open = await findOpenTasks(db, today)
  const events = await findEvents(db, oldest)
  const views = await db
    .select()
    .from(taskViews)
    .where(
      inArray(taskViews.taskId, [...new Set(events.map((one) => one.taskId))])
    )
  // Whoever got an email about an urgent task knows it already.
  const told = await db
    .select({ userId: emails.userId, path: emails.path })
    .from(emails)
    .where(and(eq(emails.kind, "task"), gt(emails.createdAt, oldest)))

  const summaries = people.map((person) => {
    const since = sinceFor(person)
    const mine = open.filter(
      (task) =>
        task.assigneeId === person.employeeId && task.givenBy !== person.userId
    )
    const dueIds = new Set<string>()
    const countDue = (isIt: (dueOn: string) => boolean) => {
      const due = mine.filter(({ dueOn }) => dueOn !== null && isIt(dueOn))
      due.forEach(({ id }) => dueIds.add(id))
      return due.length
    }
    const news: News = {
      // What was due since the last email is overdue for the first time now.
      overdue: countDue(
        (dueOn) => dueOn >= officeToday(since) && dueOn < today
      ),
      due: countDue((dueOn) => dueOn === today),
      fresh: [],
      toCheck: [],
      sentBack: [],
      named: [],
    }

    const counted = new Set(dueIds)
    // The last thing that happened to a task counts.
    for (const event of events) {
      const { task, taskId } = event
      const seen = views.find(
        (view) => view.taskId === taskId && view.userId === person.userId
      )
      const isNew =
        event.at > since &&
        event.userId !== person.userId &&
        event.id > (seen?.seenEvent ?? 0)
      if (!isNew || counted.has(taskId)) continue
      const isMine = task.assigneeId === person.employeeId
      const isOurs =
        task.assigneeId === null &&
        task.team !== null &&
        person.teams.includes(task.team)
      const wasTold = told.some(
        ({ userId, path }) =>
          userId === person.userId && path === `/tasks/${taskId}`
      )
      const list = event.mentions.includes(person.employeeId)
        ? news.named
        : event.kind === "sent_to_check"
          ? task.status === "to_check" && task.givenBy === person.userId
            ? news.toCheck
            : null
          : isClosed(task.status) || !(isMine || isOurs)
            ? null
            : event.kind === "sent_back"
              ? news.sentBack
              : event.kind !== "comment" &&
                  // Whoever started on it knows it already.
                  task.status === "todo" &&
                  !wasTold
                ? news.fresh
                : null
      if (!list) continue
      list.push(event.by.name)
      counted.add(taskId)
    }
    return { person, news, sentences: sentencesFor(news) }
  })

  // When there are too many, whoever is late hears first.
  const toSend = summaries
    .filter(
      ({ person, sentences }) => person.wantsSummary && sentences.length > 0
    )
    .sort((one, other) => other.news.overdue - one.news.overdue)
  const room = Math.min(
    mostSummaries,
    mostTaskEmails - (await taskEmailsToday(db))
  )
  const sent = toSend.slice(0, Math.max(room, 0))
  const later = new Set(toSend.slice(sent.length).map(({ person }) => person))

  await db.transaction(async (tx) => {
    for (const { person, sentences } of sent) {
      await saveFor(tx, today, eq(users.id, person.userId), {
        kind: "task",
        subject:
          sentences.length === 1 ? sentences[0] : "Your tasks for this morning",
        text: `${sentences.join(". ")}. You can switch off this morning email under My tasks.`,
        button: "Open my tasks",
        path: "/tasks",
      })
    }
    const done = people
      .filter((person) => !later.has(person))
      .map(({ userId }) => userId)
    if (done.length > 0) {
      await tx
        .update(users)
        .set({ tasksSummedAt: now })
        .where(inArray(users.id, done))
    }
  })
}

type Reader = {
  userId: string
  employeeId: string
  wantsSummary: boolean
  summedAt: Date | null
  teams: TaskTeam[]
}

/** Everyone who works today and has used their login. */
async function findReaders(db: Database, today: string): Promise<Reader[]> {
  const statuses = currentStatuses(db, today)
  const isIt = await doesItWork(db, today)
  const rows = await db
    .select({
      userId: users.id,
      employeeId: sql<string>`${users.employeeId}`,
      wantsSummary: users.wantsTaskSummary,
      summedAt: users.tasksSummedAt,
      isHr: sql<boolean>`${hasRole(db, "hr")}`,
      isIt: sql<boolean>`${isIt}`,
    })
    .from(users)
    .innerJoin(statuses, eq(statuses.employeeId, users.employeeId))
    .where(
      and(
        isNull(users.disabledAt),
        isNotNull(users.authUserId),
        ne(statuses.status, "left"),
        notLike(users.email, "%@example.com"),
        not(isAwayOn(users.employeeId, today))
      )
    )
  return rows.map(({ isHr, isIt, ...person }) => ({
    ...person,
    teams: [
      ...(isHr ? (["hr"] as const) : []),
      ...(isIt ? (["it"] as const) : []),
    ],
  }))
}

/** With a day up to today, without what people keep to themselves. */
const findOpenTasks = (db: Database, today: string) =>
  db
    .select({
      id: tasks.id,
      assigneeId: tasks.assigneeId,
      givenBy: tasks.givenBy,
      dueOn: tasks.dueOn,
    })
    .from(tasks)
    .where(
      and(
        inArray(tasks.status, ["todo", "in_progress"]),
        eq(tasks.isPrivate, false),
        lte(tasks.dueOn, today),
        gte(tasks.dueOn, addDays(today, -daysBack))
      )
    )

/** What can be news for someone, the latest first. */
const findEvents = (db: Database, since: Date) =>
  db
    .select({
      id: taskEvents.id,
      taskId: taskEvents.taskId,
      userId: taskEvents.userId,
      kind: taskEvents.kind,
      mentions: taskEvents.mentions,
      at: taskEvents.at,
      by: userName(employees),
      task: {
        assigneeId: tasks.assigneeId,
        team: tasks.team,
        givenBy: tasks.givenBy,
        status: tasks.status,
      },
    })
    .from(taskEvents)
    .innerJoin(tasks, eq(tasks.id, taskEvents.taskId))
    .innerJoin(users, eq(users.id, taskEvents.userId))
    .leftJoin(employees, eq(employees.id, users.employeeId))
    .where(
      and(
        gt(taskEvents.at, since),
        eq(tasks.isPrivate, false),
        or(
          inArray(taskEvents.kind, [
            "created",
            "assigned",
            "handed_back",
            "sent_to_check",
            "sent_back",
          ]),
          sql`cardinality(${taskEvents.mentions}) > 0`
        )
      )
    )
    .orderBy(sql`${taskEvents.id} desc`)

export async function getTaskEmails({
  db,
  actor,
}: Context): Promise<TaskEmails> {
  const [{ morning }] = await db
    .select({ morning: users.wantsTaskSummary })
    .from(users)
    .where(eq(users.id, actor.userId))
  return { morning }
}

const taskEmailsInput = z.strictObject({ morning: z.boolean() })

export async function changeTaskEmails(
  { db, actor }: Context,
  input: unknown
): Promise<void> {
  const { morning } = parseInput(taskEmailsInput, input)
  await db
    .update(users)
    .set({ wantsTaskSummary: morning })
    .where(eq(users.id, actor.userId))
}
