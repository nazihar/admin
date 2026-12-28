import { and, eq, inArray, or, sql, type SQL } from "drizzle-orm"

import { employees, projects, taskFollowers, tasks, users } from "../db/schema"
import type { NewsKind, NewsStatus } from "../shared/notifications"
import type { TaskEventKind } from "../shared/tasks"
import type { Actor } from "./actor"
import type { Database } from "./database"
import { doesItWork, hasRole } from "./has-role"
import { settle, tell, type NewsToTell } from "./news"

// What the bell says about tasks. Nobody hears about private ones.

export const taskPath = (id: string) => `/tasks/${id}`

/** What everyone in a task hears when it ends or opens again. */
const endings: Partial<
  Record<TaskEventKind, { text: string; status?: NewsStatus }>
> = {
  done: { text: "finished a task", status: "done" },
  cancelled: { text: "cancelled a task", status: "cancelled" },
  reopened: { text: "opened a task again" },
}

type Task = {
  assigneeId: string | null
  team: "hr" | "it" | null
  aboutId: string | null
}

/** For a query on users: whoever does it, or the team while nobody took it. */
export async function whoDoes(
  db: Database,
  today: string,
  { assigneeId, team, aboutId }: Task
): Promise<SQL | undefined> {
  if (assigneeId) return eq(users.employeeId, assigneeId)
  return and(
    team === "it" ? await doesItWork(db, today) : hasRole(db, "hr"),
    // HR and IT don't handle their own joining or leaving.
    aboutId
      ? sql`${users.employeeId} is distinct from ${aboutId}::uuid`
      : undefined
  )
}

/** Call it after the change, with the event that is saved for it. */
export async function tellAboutTask(
  db: Database,
  today: string,
  actor: Actor,
  id: string,
  event: { kind: TaskEventKind; changed?: string[]; mentions?: string[] }
): Promise<void> {
  const [task] = await db
    .select({
      title: tasks.title,
      status: tasks.status,
      priority: tasks.priority,
      assigneeId: tasks.assigneeId,
      team: tasks.team,
      givenBy: tasks.givenBy,
      isPrivate: tasks.isPrivate,
      projectKind: projects.kind,
      aboutId: projects.aboutId,
    })
    .from(tasks)
    .leftJoin(projects, eq(projects.id, tasks.projectId))
    .where(eq(tasks.id, id))
  if (task.isPrivate) return

  const send = (
    who: SQL | undefined,
    news: Pick<NewsToTell, "kind" | "text" | "status">
  ) =>
    tell(db, today, who, {
      ...news,
      by: actor.userId,
      detail: task.title,
      path: taskPath(id),
    })
  const doer = await whoDoes(db, today, task)
  // Whoever starts someone's joining or leaving gives its tasks for HR.
  const giver = and(
    eq(users.id, task.givenBy),
    task.projectKind ? hasRole(db, "hr") : undefined
  )
  const everyone = or(
    task.assigneeId ? doer : undefined,
    giver,
    and(
      eq(users.wantsFollowed, true),
      inArray(
        users.employeeId,
        db
          .select({ id: taskFollowers.employeeId })
          .from(taskFollowers)
          .where(eq(taskFollowers.taskId, id))
      )
    )
  )

  const { kind, mentions = [], changed = [] } = event
  if (kind === "comment") {
    const named = inArray(users.employeeId, mentions)
    if (mentions.length > 0) {
      await send(named, { kind: "task_named", text: "named you in a comment" })
    }
    const others = and(
      everyone,
      mentions.length > 0
        ? sql`(${users.employeeId} is null or not ${named})`
        : undefined
    )
    return send(others, { kind: "task_news", text: "commented on a task" })
  }

  const isUrgent = task.priority === "urgent"
  if (kind === "changed") {
    const isDoing = task.status === "todo" || task.status === "in_progress"
    if (!isUrgent || !isDoing || !changed.includes("priority")) return
    return send(doer, {
      kind: "task_urgent",
      text: "made a task urgent",
      status: "urgent",
    })
  }

  // It is someone else's turn now, or it has started.
  await settle(db, [taskPath(id)])
  const ending = endings[kind]
  if (ending) return send(everyone, { kind: "task_news", ...ending })
  if (kind === "sent_to_check") {
    return send(giver, {
      kind: "task_to_check",
      text: "asks you to check a task",
    })
  }
  if (kind === "sent_back") {
    return send(doer, {
      kind: "task_sent_back",
      text: "sent a task back to you",
      status: "returned",
    })
  }
  if (kind === "created" || kind === "assigned" || kind === "handed_back") {
    const whom = task.assigneeId ? "you" : task.team!.toUpperCase()
    const what = isUrgent ? "an urgent task" : "a task"
    return send(doer, {
      ...givenKind(isUrgent),
      text:
        kind === "handed_back"
          ? `handed ${what} back to ${whom}`
          : `gave ${whom} ${what}`,
    })
  }
}

function groupBy<T>(items: T[], keyOf: (item: T) => string | null) {
  const groups = new Map<string | null, T[]>()
  for (const item of items) {
    const key = keyOf(item)
    groups.set(key, [...(groups.get(key) ?? []), item])
  }
  return groups
}

const givenKind = (
  isUrgent: boolean
): { kind: NewsKind; status?: NewsStatus } =>
  isUrgent ? { kind: "task_urgent", status: "urgent" } : { kind: "task_given" }

type NewTask = Pick<Task, "assigneeId" | "team"> & {
  id: string
  title: string
  isUrgent: boolean
}

/** One for each person or team who gets several tasks of a new project. */
export async function tellAboutNewTasks(
  db: Database,
  today: string,
  actor: Actor,
  project: { name: string; aboutId: string | null },
  created: NewTask[]
): Promise<void> {
  const byDoer = groupBy(created, ({ assigneeId, team }) => assigneeId ?? team)
  for (const theirs of byDoer.values()) {
    const first = theirs.find(({ isUrgent }) => isUrgent) ?? theirs[0]
    const whom = first.assigneeId ? "you" : first.team!.toUpperCase()
    const what = first.isUrgent ? "an urgent task" : "a task"
    await tell(
      db,
      today,
      await whoDoes(db, today, { ...first, aboutId: project.aboutId }),
      {
        ...givenKind(first.isUrgent),
        by: actor.userId,
        text: `gave ${whom} ${theirs.length > 1 ? `${theirs.length} tasks` : what}`,
        detail: theirs.length > 1 ? project.name : first.title,
        path: taskPath(first.id),
      }
    )
  }
}

/** For whoever goes on with the work of someone who left. */
export async function tellHandedOver(
  db: Database,
  today: string,
  handed: (Omit<NewTask, "isUrgent"> & { fromId: string })[]
): Promise<void> {
  await settle(
    db,
    handed.map(({ id }) => taskPath(id))
  )
  const byDoer = groupBy(
    handed,
    ({ assigneeId, team, fromId }) => `${assigneeId ?? team} ${fromId}`
  )
  for (const theirs of byDoer.values()) {
    const [first] = theirs
    const [{ name }] = await db
      .select({ name: employees.fullName })
      .from(employees)
      .where(eq(employees.id, first.fromId))
    const isOne = theirs.length === 1
    const what = isOne ? "A task" : `${theirs.length} tasks`
    const whose = first.assigneeId
      ? `${isOne ? "is" : "are"} yours now`
      : `${isOne ? "waits" : "wait"} for ${first.team!.toUpperCase()} now`
    await tell(
      db,
      today,
      await whoDoes(db, today, { ...first, aboutId: first.fromId }),
      {
        kind: "task_handed_over",
        by: null,
        text: `${what} of ${name}, who left, ${whose}`,
        detail: isOne ? first.title : null,
        path: taskPath(first.id),
      }
    )
  }
}
