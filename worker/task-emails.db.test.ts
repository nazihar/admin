import { eq, sql } from "drizzle-orm"
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest"

import { addSampleData, sampleSignIn } from "../db/sample-data"
import {
  emails,
  employees,
  leaveRequests,
  leaveTypes,
  officeSettings,
  requests,
  statusHistory,
  taskEvents,
  tasks,
  users,
} from "../db/schema"
import { freshDatabase } from "../db/test-database"
import { addDays } from "../shared/leave-days"
import type { NewTask } from "../shared/tasks"
import { officeToday } from "../shared/today"
import { findActor } from "./actor"
import {
  assignTask,
  addTask,
  changeTask,
  commentOnTask,
  handBackTask,
  markTaskSeen,
  moveTask,
} from "./task-changes"
import { handOverWork } from "./handover"
import { changeTaskEmails, emailTaskSummaries } from "./task-emails"
import { getTask } from "./tasks"

const { db, close } = await freshDatabase()
afterAll(close)

const [hr, babul, champa, dipu, esha] = [1, 2, 3, 4, 5]
const today = officeToday()
const codeOf = (person: number) => `NZ-000${person}`
const as = async (person: number) => ({
  db,
  today,
  actor: (await findActor(db, sampleSignIn(person), today))!,
})

beforeAll(async () => {
  await addSampleData(db)
  // Nobody at example.com gets emails, and every day is a working day here.
  await db
    .update(users)
    .set({ email: sql`replace(${users.email}, 'example.com', 'office.test')` })
  await db.update(officeSettings).set({ weekend: [] })
})
beforeEach(async () => {
  await db.delete(emails)
  await db.delete(taskEvents)
  await db.execute(sql`truncate tasks cascade`)
  await db.update(users).set({ tasksSummedAt: null, wantsTaskSummary: true })
})

const give = async (
  giver: number,
  person: number | "hr",
  values: Partial<NewTask> = {}
) =>
  addTask(await as(giver), {
    title: "A secret title",
    details: null,
    person: person === "hr" ? null : codeOf(person),
    team: person === "hr" ? "hr" : null,
    dueOn: null,
    priority: "normal",
    needsCheck: false,
    isPrivate: false,
    repeats: null,
    steps: [],
    followers: [],
    projectId: null,
    ...values,
  } satisfies NewTask)

/** Who got what, by the number of the person. */
async function sent() {
  const rows = await db
    .select({
      signIn: users.authUserId,
      subject: emails.subject,
      text: emails.text,
    })
    .from(emails)
    .innerJoin(users, eq(users.id, emails.userId))
    .orderBy(users.authUserId)
  for (const { subject, text } of rows) {
    expect(subject + text).not.toContain("secret")
  }
  return rows.map(({ signIn, subject, text }) => ({
    person: Number(signIn!.split("-")[1]),
    subject,
    text,
  }))
}

const morning = (now = new Date(Date.now() + 1000)) =>
  emailTaskSummaries(db, today, now)

it("emails at once only for an urgent task, and only whoever does it", async () => {
  await give(hr, babul)
  await give(hr, babul, { priority: "high" })
  await give(hr, hr, { priority: "urgent" })
  expect(await sent()).toEqual([])

  const id = await give(hr, babul, {
    priority: "urgent",
    followers: [codeOf(dipu)],
  })
  expect(await sent()).toMatchObject([
    { person: babul, subject: "Ayesha Sample has an urgent task for you" },
  ])
  // Back and forth is still one email.
  await changeTask(await as(hr), id, { priority: "high" })
  await changeTask(await as(hr), id, { priority: "urgent" })
  expect(await sent()).toHaveLength(1)
  await assignTask(await as(hr), id, { person: codeOf(dipu), team: null })
  expect((await sent()).map(({ person }) => person)).toEqual([babul, dipu])
})

it("tells everyone in a team about an urgent task that nobody took", async () => {
  await give(babul, "hr", { priority: "urgent" })
  const [email] = await sent()
  expect(email.person).toBe(hr)
  expect(email.text).toContain("everyone in HR")
})

it("sends one email in the morning, and only news", async () => {
  await give(hr, babul, { dueOn: today })
  await give(esha, babul)
  await give(esha, babul)
  await give(babul, babul, { dueOn: today })
  await give(dipu, dipu, { isPrivate: true, dueOn: today })
  await morning()
  const [email, ...others] = await sent()
  expect(others).toEqual([])
  expect(email.person).toBe(babul)
  expect(email.text).toMatch(
    /^1 task is due today\. Esha Demo gave you 2 tasks\. You can/
  )

  // The next morning has nothing new to say.
  await db.delete(emails)
  await morning()
  expect((await sent()).map(({ text }) => text)).toEqual([
    expect.stringMatching(/^1 task is due today\. You can/),
  ])
})

it("tells about an overdue task once", async () => {
  const id = await give(hr, babul)
  await db
    .update(tasks)
    .set({ dueOn: addDays(today, -1) })
    .where(eq(tasks.id, id))
  await morning()
  expect(await sent()).toMatchObject([
    { person: babul, subject: "1 task is overdue" },
  ])
  await db.delete(emails)
  await morning()
  expect(await sent()).toEqual([])
})

it("leaves out what someone opened, comments, and what is finished", async () => {
  const seen = await give(hr, babul)
  const { events } = await getTask(await as(babul), seen)
  await markTaskSeen(await as(babul), seen, { event: events.at(-1)!.id })
  await commentOnTask(await as(hr), seen, { message: "Any news?" })
  const done = await give(hr, champa)
  await moveTask(await as(champa), done, { status: "done" })
  await morning()
  expect(await sent()).toEqual([])
})

it("tells about a check, what was sent back, and a name in a comment", async () => {
  const toCheck = await give(hr, babul, { needsCheck: true })
  await moveTask(await as(babul), toCheck, { status: "to_check" })
  const back = await give(hr, champa, { needsCheck: true })
  await moveTask(await as(champa), back, { status: "to_check" })
  await moveTask(await as(hr), back, { status: "in_progress", message: "No" })
  await commentOnTask(await as(hr), toCheck, {
    message: "Look",
    mentions: [codeOf(dipu)],
  })
  await morning()
  expect(
    (await sent()).map(({ person, subject }) => [person, subject])
  ).toEqual([
    [hr, "1 task from Babul Example waits for your check"],
    [champa, "Ayesha Sample sent 1 task back to you"],
    [dipu, "Ayesha Sample named you in a comment"],
  ])
})

it("goes by the last step of a task", async () => {
  // Sent back to one person, and then given to another.
  const id = await give(hr, champa, { needsCheck: true })
  await moveTask(await as(champa), id, { status: "to_check" })
  await moveTask(await as(hr), id, { status: "in_progress", message: "No" })
  await assignTask(await as(hr), id, { person: codeOf(babul), team: null })
  // Sent back, and finished again without opening it.
  const again = await give(hr, dipu, { needsCheck: true })
  await moveTask(await as(dipu), again, { status: "to_check" })
  await moveTask(await as(hr), again, { status: "in_progress", message: "No" })
  await moveTask(await as(dipu), again, { status: "to_check" })
  await morning()
  expect(
    (await sent()).map(({ person, subject }) => [person, subject])
  ).toEqual([
    [hr, "1 task from Dipu Placeholder waits for your check"],
    [babul, "Ayesha Sample gave you 1 task"],
  ])
})

it("tells about an urgent task that was handed back", async () => {
  const id = await give(hr, babul, { priority: "urgent" })
  await handBackTask(await as(babul), id, { message: "I'm away" })
  const [email] = await sent()
  expect(email.person).toBe(hr)
  expect(email.text).toContain("handed an urgent task back to you")

  // What waits for a check asks nothing of whoever did it.
  await db.delete(emails)
  const checked = await give(hr, champa, { needsCheck: true })
  await moveTask(await as(champa), checked, { status: "to_check" })
  await changeTask(await as(hr), checked, { priority: "urgent" })
  expect(await sent()).toEqual([])
})

it("tells a manager about the tasks of someone who left", async () => {
  await give(babul, champa)
  const [{ id }] = await db
    .select({ id: employees.id })
    .from(employees)
    .where(eq(employees.number, champa))
  await db
    .insert(statusHistory)
    .values({ employeeId: id, effectiveFrom: today, status: "left" })
  await handOverWork(db, today)
  await morning()
  expect(await sent()).toMatchObject([
    {
      person: esha,
      subject: "1 task of Champa Testwala, who left, is yours now",
    },
  ])
  await db.delete(statusHistory).where(eq(statusHistory.status, "left"))
})

it("sends nothing on a day off, on leave, or when switched off", async () => {
  await give(hr, babul, { dueOn: today })
  await give(hr, dipu, { dueOn: today })
  await db.update(officeSettings).set({ weekend: [0, 1, 2, 3, 4, 5, 6] })
  await morning()
  expect(await sent()).toEqual([])
  await db.update(officeSettings).set({ weekend: [] })

  await changeTaskEmails(await as(babul), { morning: false })
  const { actor } = await as(dipu)
  const [{ id: typeId }] = await db.select().from(leaveTypes).limit(1)
  const [{ id: requestId }] = await db
    .insert(requests)
    .values({
      kind: "leave",
      employeeId: actor.employeeId!,
      before: {},
      after: {},
      status: "approved",
      decidedBy: actor.userId,
      decidedAt: new Date(),
    })
    .returning({ id: requests.id })
  await db.insert(leaveRequests).values({
    requestId,
    typeId,
    startsOn: today,
    endsOn: today,
    daysByYear: {},
  })
  await morning()
  expect(await sent()).toEqual([])

  // Back from leave, the news is still there.
  await db.delete(leaveRequests)
  await db.delete(requests)
  await morning()
  expect((await sent()).map(({ person }) => person)).toEqual([dipu])
})

it("stops at 30 emails a day, and keeps the rest for the next morning", async () => {
  await give(hr, babul)
  const { actor } = await as(hr)
  const old = Array.from({ length: 30 }, () => ({
    userId: actor.userId,
    kind: "task" as const,
    subject: "",
    text: "",
    button: "",
    path: "",
  }))
  await db.insert(emails).values(old)
  await give(hr, dipu, { priority: "urgent" })
  await morning()
  expect(await db.$count(emails)).toBe(30)
  await db.delete(emails)
  await morning()
  expect((await sent()).map(({ person }) => person)).toEqual([babul, dipu])
})
