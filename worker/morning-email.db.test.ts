import { eq, sql } from "drizzle-orm"
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest"

import { addSampleData, sampleSignIn } from "../db/sample-data"
import {
  emails,
  employees,
  employmentTerms,
  leaveRequests,
  leaveTypes,
  news,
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
import { emailMornings } from "./morning-email"
import { addNotice, changeNotice, readNotice, removeNotice } from "./notices"
import {
  changeNotificationSettings,
  changeOwnNotifications,
  getNotificationSettings,
} from "./notification-settings"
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
  await db.delete(news)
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
    priority: "medium",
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
  emailMornings(db, today, { most: 90 }, now)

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
    { person: babul, subject: "Ayesha Sample gave you an urgent task" },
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
  expect(email.text).toContain("gave HR an urgent task")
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
    /^1 task is due today\.\nEsha Demo gave you tasks\.\nYou can/
  )

  // The next morning has nothing new to say.
  await db.delete(emails)
  await morning()
  expect((await sent()).map(({ text }) => text)).toEqual([
    expect.stringMatching(/^1 task is due today\.\nYou can/),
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
    [hr, "Babul Example asks you to check a task"],
    [champa, "Ayesha Sample sent a task back to you"],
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
    [hr, "Dipu Placeholder asks you to check a task"],
    [babul, "Ayesha Sample gave you a task"],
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
      subject: "A task of Champa Testwala, who left, is yours now",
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

  await changeOwnNotifications(await as(babul), {
    answers: true,
    memos: true,
    morning: false,
    followed: true,
  })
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

it("keeps what a day has no room for until the next morning", async () => {
  await give(hr, babul)
  await give(hr, dipu, { dueOn: today })
  await db
    .update(tasks)
    .set({ dueOn: addDays(today, -1) })
    .where(eq(tasks.dueOn, today))
  const few = (now: Date) => emailMornings(db, today, { most: 2 }, now)
  await few(new Date(Date.now() + 1000))
  // Whoever is late hears first.
  expect((await sent()).map(({ person }) => person)).toEqual([dipu])
  await db.delete(emails)
  await few(new Date(Date.now() + 2000))
  expect((await sent()).map(({ person }) => person)).toEqual([babul])
})

const addNews = async (
  person: number,
  values: Partial<typeof news.$inferInsert> = {}
) => {
  const { actor } = await as(person)
  await db.insert(news).values({
    userId: actor.userId,
    kind: "change_suggested",
    byUserId: (await as(champa)).actor.userId,
    text: "suggested a change to their record",
    detail: "A secret detail",
    path: "/approvals/1",
    ...values,
  })
}

it("puts all kinds of news in one email, and not what was read", async () => {
  await addNews(hr)
  await addNews(hr, { path: "/approvals/2" })
  await addNews(hr, { path: "/approvals/3", readAt: new Date() })
  await addNews(hr, { path: "/approvals/4", doneAt: new Date() })
  await addNews(hr, { kind: "document_sent", text: "sent in a document" })
  // Only under the bell.
  await addNews(hr, { kind: "leave_file_added" })
  await give(babul, hr, { dueOn: today })
  await morning()
  const [email, ...others] = await sent()
  expect(others).toEqual([])
  expect(email.subject).toBe("What is new and due this morning")
  expect(email.text.split("\n").slice(0, -1)).toEqual([
    "1 task is due today.",
    "2 suggested changes to records wait for your answer.",
    "Champa Testwala sent in a document.",
  ])
  await db.delete(emails)
  await db.execute(sql`truncate tasks cascade`)
  await morning(new Date(Date.now() + 2000))
  expect(await sent()).toEqual([])
})

it("takes along the emails that yesterday had no room for", async () => {
  const { actor } = await as(babul)
  const about = { path: "/requests/1", text: "approved your leave" }
  const waits = { userId: actor.userId, subject: "", text: "", button: "" }
  for (const [path, sentAt] of [
    ["/requests/1", null],
    ["/requests/2", new Date()],
  ] as const) {
    await addNews(babul, { ...about, kind: "request_answered", path })
    await db.insert(emails).values({
      ...waits,
      path,
      sentAt,
      kind: "news",
      newsKind: "request_answered",
    })
  }
  await db
    .insert(emails)
    .values({ ...waits, path: "/approvals/9", kind: "news", mustAct: true })
  await morning()
  expect((await sent()).map(({ subject }) => subject).sort()).toEqual([
    "",
    "",
    "Champa Testwala approved your leave",
  ])
})

it("follows how an admin wants each kind", async () => {
  const context = await as(6)
  const change = (input: unknown) => changeNotificationSettings(context, input)
  await change({ kind: "change_suggested", way: "never" })
  await change({ kind: "task_due", way: "never" })
  await addNews(hr)
  await give(hr, babul, { dueOn: today })
  await db.delete(news).where(eq(news.kind, "task_given"))
  await morning()
  expect(await sent()).toEqual([])
  await change({ kind: "task_given", way: "at_once" })
  await give(hr, babul)
  expect(await sent()).toMatchObject([
    { person: babul, subject: "Ayesha Sample gave you a task" },
  ])

  const { ways } = await getNotificationSettings(context, 90)
  expect(ways).toEqual({
    change_suggested: "never",
    task_due: "never",
    task_given: "at_once",
  })
  for (const kind of ["change_suggested", "task_due", "task_given"] as const) {
    await change({ kind, way: "morning" })
  }
  expect((await getNotificationSettings(context, 90)).ways).toEqual({})
  // Whoever has to act always hears at once, and only an admin decides.
  for (const wrong of [
    { kind: "request_sent", way: "never" },
    { kind: "task_due", way: "at_once" },
    { reminderDays: 0, emailsNotices: true },
  ]) {
    await expect(change(wrong)).rejects.toThrow("invalid")
  }
  const other = await as(hr)
  await expect(
    changeNotificationSettings(other, { kind: "task_given", way: "never" })
  ).rejects.toThrow()
  await expect(getNotificationSettings(other, 90)).rejects.toThrow()
})

it("has important notices until someone opens them, if admins allow it", async () => {
  const notice = {
    title: "A secret notice",
    body: "Words",
    shownUntil: addDays(today, 3),
  }
  const id = await addNotice(await as(hr), notice)
  await readNotice(await as(babul), id)
  await morning()
  expect(await sent()).toEqual([])

  const company = { reminderDays: 2, emailsNotices: false }
  await changeNotificationSettings(await as(6), company)
  await changeNotice(await as(hr), id, { isImportant: true })
  await morning()
  expect(await sent()).toEqual([])

  await changeNotificationSettings(await as(6), {
    ...company,
    emailsNotices: true,
  })
  await changeNotice(await as(hr), id, { tellAgain: true })
  await readNotice(await as(dipu), id)
  await morning(new Date(Date.now() + 3000))
  const people = (await sent()).map(({ person }) => person)
  expect(people).toContain(babul)
  expect(people).not.toContain(dipu)
  expect(people).not.toContain(hr)
  await removeNotice(await as(hr), id)
})

it("counts what ends soon for HR once, without saying whose", async () => {
  const [{ id }] = await db
    .select({ id: employees.id })
    .from(employees)
    .where(eq(employees.number, champa))
  await db
    .update(employmentTerms)
    .set({ contractEnd: null, probationEnd: null })
  await db
    .insert(employmentTerms)
    .values({ employeeId: id, contractEnd: addDays(today, 14) })
    .onConflictDoUpdate({
      target: employmentTerms.employeeId,
      set: { contractEnd: addDays(today, 14) },
    })
  await morning()
  await morning()
  expect(await sent()).toMatchObject([
    { person: hr, subject: "1 probation or contract ends within 14 days" },
  ])
  await db.update(employmentTerms).set({ contractEnd: addDays(today, -1) })
  await morning()
  expect(await sent()).toHaveLength(2)
  await db.update(employmentTerms).set({ contractEnd: null })
})

it("warns once about a device that missed a working day", async () => {
  const run = (deviceSeenAt: string) =>
    emailMornings(db, today, { most: 90, deviceSeenAt })
  const ago = (days: number) =>
    new Date(Date.now() - days * 24 * 3600 * 1000).toISOString()
  await run(ago(0))
  await run(ago(1))
  expect(await sent()).toEqual([])
  await run(ago(3))
  await run(ago(3))
  const rows = await sent()
  expect(rows.map(({ person }) => person)).toEqual([hr, 6])
  expect(rows[0].subject).toMatch(
    /^The attendance device hasn't connected since/
  )
})
