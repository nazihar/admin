import { eq, gte } from "drizzle-orm"

import {
  holidays,
  officeSettings,
  projects,
  taskEvents,
  taskFollowers,
  tasks,
  taskSteps,
} from "../db/schema"
import { workingDates } from "../shared/leave-days"
import { nextDay } from "../shared/repeats"
import type { Actor } from "./actor"
import { shareTaskFiles } from "./attached-files"
import type { Database } from "./database"

/**
 * Makes the next one once a repeating task is done. The done one doesn't
 * repeat anymore, so opening and finishing it again makes no second one.
 */
export async function repeatTask(
  tx: Database,
  actor: Actor,
  today: string,
  id: string,
  isGiverGone: boolean
): Promise<void> {
  const [{ task, projectClosedAt }] = await tx
    .select({ task: tasks, projectClosedAt: projects.closedAt })
    .from(tasks)
    .leftJoin(projects, eq(projects.id, tasks.projectId))
    .where(eq(tasks.id, id))
  const { repeats, repeatsFrom, dueOn } = task
  // A closed project gets no new tasks.
  if (!repeats || !repeatsFrom || !dueOn || projectClosedAt) return

  const [{ weekend }] = await tx
    .select({ weekend: officeSettings.weekend })
    .from(officeSettings)
  const coming = await tx
    .select({ date: holidays.date })
    .from(holidays)
    .where(gte(holidays.date, today))
  const office = { weekend, holidays: new Set(coming.map(({ date }) => date)) }
  const isDayOff = (date: string) =>
    workingDates(date, date, office).length === 0

  const [{ id: nextId }] = await tx
    .insert(tasks)
    .values({
      title: task.title,
      details: task.details,
      priority: task.priority,
      dueOn: nextDay(repeats, repeatsFrom, dueOn, today, isDayOff),
      repeats,
      repeatsFrom,
      // What was given to a team waits for anyone in it again.
      assigneeId: task.team ? null : task.assigneeId,
      team: task.team,
      // Otherwise nobody could change or stop it anymore.
      givenBy: isGiverGone ? actor.userId : task.givenBy,
      needsCheck: task.needsCheck && !isGiverGone,
      isPrivate: task.isPrivate && !task.team,
      projectId: task.projectId,
    })
    .returning({ id: tasks.id })
  const steps = await tx
    .select({ title: taskSteps.title })
    .from(taskSteps)
    .where(eq(taskSteps.taskId, id))
    .orderBy(taskSteps.id)
  if (steps.length > 0) {
    await tx
      .insert(taskSteps)
      .values(steps.map(({ title }) => ({ taskId: nextId, title })))
  }
  const followers = await tx
    .select({ employeeId: taskFollowers.employeeId })
    .from(taskFollowers)
    .where(eq(taskFollowers.taskId, id))
  if (followers.length > 0) {
    await tx
      .insert(taskFollowers)
      .values(followers.map((one) => ({ ...one, taskId: nextId })))
  }
  await shareTaskFiles(tx, id, nextId)
  await tx
    .insert(taskEvents)
    .values({ taskId: nextId, userId: actor.userId, kind: "repeated" })
  await tx
    .update(tasks)
    .set({ repeats: null, repeatsFrom: null })
    .where(eq(tasks.id, id))
}
