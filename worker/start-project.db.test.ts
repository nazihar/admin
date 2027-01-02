import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import {
  addSampleData,
  giveRole,
  noAuth,
  sampleSignIn,
  testIdentify,
} from "../db/sample-data"
import {
  activityLog,
  emails,
  employees,
  statusHistory,
  tasks,
  userRoles,
  users,
} from "../db/schema"
import { freshDatabase } from "../db/test-database"
import { addDays } from "../shared/leave-days"
import type {
  ExpectedPerson,
  ProjectDetails,
  ProjectSummary,
} from "../shared/projects"
import type { TaskLists, TaskSummary, TeamTasks } from "../shared/tasks"
import type {
  ProjectStart,
  Templates,
  TemplateTaskValues,
} from "../shared/templates"
import { officeToday } from "../shared/today"
import { createApp } from "./app"

const { db, close } = await freshDatabase()
afterAll(close)
beforeAll(() => addSampleData(db))

const app = createApp({
  connectAuth: noAuth,
  identify: testIdentify,
  openDatabase: () => Promise.resolve({ db, close: () => Promise.resolve() }),
})

// 1 is HR and manages 2, 5 and 8. 5 manages 3 and 6. 6 is an admin.
const [hr, babul, champa, dipu, esha, farid] = [1, 2, 3, 4, 5, 6]
const codeOf = (person: number) => `NG-000${person}`
const today = officeToday()

async function send(
  person: number,
  method: string,
  path: string,
  body?: unknown
) {
  const response = await app.request(
    `/api${path}`,
    {
      method,
      headers: {
        "Content-Type": "application/json",
        "Test-Sign-In": sampleSignIn(person),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    { APP_ENV: "test" }
  )
  const text = await response.text()
  return {
    status: response.status,
    body: (text ? JSON.parse(text) : null) as unknown,
  }
}

const statusOf = async (...values: Parameters<typeof send>) =>
  (await send(...values)).status
const idOf = ({ body }: { body: unknown }) => (body as { id: string }).id
const templateFor = async (kind: "joining" | "leaving") =>
  ((await send(hr, "GET", "/templates")).body as Templates).all.find(
    (one) => one.kind === kind
  )!.id
const projectAs = async (person: number, id: string) =>
  (await send(person, "GET", `/projects/${id}`)).body as ProjectDetails
const tasksOf = async (person: number) =>
  (await send(person, "GET", "/tasks")).body as TaskLists
const addTo = (templateId: string, values: Partial<TemplateTaskValues>) =>
  send(farid, "POST", `/templates/${templateId}/tasks`, {
    title: "Task",
    details: null,
    days: 0,
    doer: "self",
    person: null,
    priority: "medium",
    steps: [],
    ...values,
  } satisfies TemplateTaskValues)

const userOf = (person: number) =>
  db
    .select({ id: users.id })
    .from(users)
    .innerJoin(employees, eq(employees.id, users.employeeId))
    .where(eq(employees.number, person))

const start = (
  person: number,
  templateId: string,
  values: Partial<ProjectStart>
) =>
  send(person, "POST", `/templates/${templateId}/start`, {
    name: "Project",
    date: addDays(today, 30),
    person: null,
    members: [],
    isOpen: false,
    ...values,
  } satisfies ProjectStart)
const startFor = async (
  who: number,
  kind: "joining" | "leaving" = "leaving",
  date = addDays(today, 30),
  starter = hr
) =>
  start(starter, await templateFor(kind), {
    name: `${kind} ${codeOf(who)}`,
    person: codeOf(who),
    date,
  })

describe("an ordinary template", () => {
  let templateId = ""
  beforeAll(async () => {
    const values = { name: "Event", description: "Each year", projectId: null }
    templateId = idOf(await send(farid, "POST", "/templates", values))
    await addTo(templateId, { title: "Book it", days: -10, steps: ["Call"] })
    await addTo(templateId, { title: "Approve it", days: -5, doer: "manager" })
    await addTo(templateId, {
      title: "Decorate",
      days: 0,
      doer: "someone",
      person: codeOf(dipu),
    })
    await addTo(templateId, { title: "Pay", days: 5, doer: "hr" })
    await addTo(templateId, { title: "Thank them", days: null })
  })

  it("starts a project with its tasks, for whoever starts it", async () => {
    const date = addDays(today, 7)
    const answer = await start(champa, templateId, {
      name: "Event 1",
      date,
      members: [codeOf(babul)],
    })
    expect(answer.status).toBe(201)
    const project = await projectAs(champa, idOf(answer))
    expect(project).toMatchObject({
      name: "Event 1",
      description: "Each year",
      owner: { code: codeOf(champa) },
      endsOn: date,
      kind: null,
      about: null,
    })
    // Whoever gets a task works on the project too.
    expect(project.members.map(({ code }) => code).sort()).toEqual(
      [babul, dipu, esha].map(codeOf)
    )
    const task = (title: string) =>
      project.tasks.find((one) => one.title === title)
    // Ten days before is already over, so it is for today.
    expect(task("Book it")).toMatchObject({
      dueOn: today,
      assignee: { code: codeOf(champa) },
      steps: { done: 0, total: 1 },
    })
    expect(task("Approve it")).toMatchObject({
      dueOn: addDays(today, 2),
      assignee: { code: codeOf(esha) },
    })
    expect(task("Decorate")?.assignee?.code).toBe(codeOf(dipu))
    expect(task("Pay")).toMatchObject({ team: "hr", assignee: null })
    expect(task("Thank them")?.dueOn).toBeNull()
  })

  it("isn't about a person, and needs a name", async () => {
    const person = codeOf(babul)
    const wrong = await start(champa, templateId, { name: "Event", person })
    expect(wrong.status).toBe(422)
    expect((await start(champa, templateId, { name: " " })).status).toBe(422)
  })

  it("doesn't change projects that were started before", async () => {
    const id = idOf(await start(champa, templateId, { name: "Event 2" }))
    await send(farid, "DELETE", `/templates/${templateId}`)
    expect((await projectAs(champa, id)).tasks).toHaveLength(5)
  })
})

describe("when someone leaves", () => {
  let id = ""
  beforeAll(async () => {
    await addTo(await templateFor("leaving"), {
      title: "Close the office accounts",
      days: 1,
      doer: "someone",
      person: codeOf(farid),
    })
    const answer = await startFor(champa)
    expect(answer.status).toBe(201)
    id = idOf(answer)
  })

  it("works out who does what, and logs it", async () => {
    const project = await projectAs(hr, id)
    expect(project).toMatchObject({
      name: "leaving NG-0003",
      kind: "leaving",
      isOwner: true,
      isOpen: false,
      endsOn: addDays(today, 30),
      about: { employee: { code: codeOf(champa) }, date: addDays(today, 30) },
    })
    const task = (title: string) =>
      project.tasks.find((one) => one.title === title)
    expect(task("Close the office accounts")).toMatchObject({
      dueOn: addDays(today, 31),
      assignee: { code: codeOf(farid) },
    })
    expect(task("Agree who takes over their work")).toMatchObject({
      dueOn: addDays(today, 16),
      assignee: { code: codeOf(esha) },
    })
    expect(task("Hand over your work and files")?.assignee?.code).toBe(
      codeOf(champa)
    )
    expect(task("Work out the final payment")).toMatchObject({
      assignee: null,
      team: "hr",
    })
    const logged = eq(activityLog.action, "project.started")
    expect(await db.$count(activityLog, logged)).toBe(1)
  })

  it("only HR sees all of it, others only their own tasks", async () => {
    const { tasks } = await projectAs(hr, id)
    for (const person of [babul, champa, dipu, esha, farid]) {
      expect(await statusOf(person, "GET", `/projects/${id}`)).toBe(404)
      const { body } = await send(person, "GET", "/projects")
      expect((body as ProjectSummary[]).map((one) => one.id)).not.toContain(id)
      for (const [path, input] of [
        ["move", { date: today }],
        ["close", undefined],
      ] as const) {
        const url = `/projects/${id}/${path}`
        expect(await statusOf(person, "POST", url, input)).toBe(404)
      }
      for (const task of tasks) {
        const isOwn = task.assignee?.code === codeOf(person)
        expect(await statusOf(person, "GET", `/tasks/${task.id}`)).toBe(
          isOwn ? 200 : 404
        )
      }
    }
    // Esha manages Champa and Farid, but learns nothing from their tasks.
    const { body } = await send(esha, "GET", "/tasks/team")
    const theirs = (body as TeamTasks).tasks.map((one) => one.id)
    for (const { id: taskId } of tasks) expect(theirs).not.toContain(taskId)
  })

  it("tells HR about its tasks under the bell only when they are due", async () => {
    const waiting = async () => {
      const { body } = await send(hr, "GET", "/tasks/waiting")
      return (body as TaskSummary[]).filter(({ project }) => project?.id === id)
    }
    const project = await projectAs(hr, id)
    const forHr = project.tasks.filter(({ team }) => team === "hr")
    expect(forHr.length).toBeGreaterThan(2)
    expect(await waiting()).toHaveLength(
      forHr.filter(({ dueOn }) => dueOn! <= today).length
    )
    await db
      .update(tasks)
      .set({ dueOn: today })
      .where(eq(tasks.id, forHr[0].id))
    expect((await waiting()).map((one) => one.id)).toContain(forHr[0].id)
    await db
      .update(tasks)
      .set({ dueOn: forHr[0].dueOn })
      .where(eq(tasks.id, forHr[0].id))
  })

  it("moves the open tasks along with the date", async () => {
    const task = (await tasksOf(champa)).mine.find(
      ({ project }) => project?.id === id
    )!
    expect(task.dueOn).not.toBeNull()
    const own = (await tasksOf(esha)).mine.find(
      ({ project }) => project?.id === id
    )!
    await send(esha, "POST", `/tasks/${own.id}/status`, { status: "done" })
    // Its days count from the new one, even if months differ in length.
    await db
      .update(tasks)
      .set({ repeats: "month", repeatsFrom: addDays(task.dueOn!, -28) })
      .where(eq(tasks.id, task.id))
    const before = (await projectAs(hr, id)).tasks
    const date = addDays(today, 40)
    const path = `/projects/${id}/move`
    expect(await statusOf(hr, "POST", path, { date })).toBe(204)
    expect(await statusOf(hr, "POST", path, { date })).toBe(409)
    const [repeating] = await db
      .select()
      .from(tasks)
      .where(eq(tasks.id, task.id))
    expect(repeating.repeatsFrom).toBe(addDays(task.dueOn!, 10))
    const after = await projectAs(hr, id)
    expect(after.about?.date).toBe(date)
    for (const moved of after.tasks) {
      const old = before.find((one) => one.id === moved.id)!
      expect(moved.dueOn).toBe(
        old.status === "done" ? old.dueOn : addDays(old.dueOn!, 10)
      )
    }
  })

  it("can get another name, but keeps its people and date", async () => {
    const path = `/projects/${id}`
    const { members } = await projectAs(hr, id)
    for (const change of [
      { owner: codeOf(babul) },
      { members: [codeOf(babul)] },
      { isOpen: true },
      { endsOn: today },
    ]) {
      const both = { name: "Other", ...change }
      expect(await statusOf(hr, "PATCH", path, both)).toBe(403)
    }
    expect(await statusOf(hr, "PATCH", path, { name: "Goodbye" })).toBe(204)
    expect(await statusOf(champa, "PATCH", path, { name: "Mine" })).toBe(404)
    expect(await projectAs(hr, id)).toMatchObject({
      name: "Goodbye",
      kind: "leaving",
      isOpen: false,
      members,
    })
  })

  it("has no second one", async () => {
    expect(await startFor(champa)).toEqual({
      status: 409,
      body: { error: "already_pending", fields: ["person"] },
    })
    expect((await startFor(champa, "joining")).status).toBe(201)
    expect(
      (await start(hr, await templateFor("leaving"), { person: "NG-0404" }))
        .status
    ).toBe(422)
  })

  it("cancels the open tasks when it is closed", async () => {
    expect(await statusOf(hr, "POST", `/projects/${id}/close`)).toBe(204)
    const statuses = (await projectAs(hr, id)).tasks.map(({ status }) => status)
    expect(new Set(statuses)).toEqual(new Set(["done", "cancelled"]))
    const mine = (await tasksOf(champa)).mine.filter(
      ({ status, project }) => status === "todo" && project?.id === id
    )
    expect(mine).toEqual([])
  })
})

it("opens a closed one again only without another one", async () => {
  const first = idOf(await startFor(dipu, "joining"))
  await send(hr, "POST", `/projects/${first}/close`)
  const second = idOf(await startFor(dipu, "joining"))
  const reopen = () => statusOf(hr, "POST", `/projects/${first}/reopen`)
  expect(await reopen()).toBe(409)
  await send(hr, "POST", `/projects/${second}/close`)
  expect(await reopen()).toBe(204)
})

it("gives back to HR, and takes it from whoever isn't in HR anymore", async () => {
  await giveRole(db, babul, "hr")
  const id = idOf(await startFor(8, "leaving", addDays(today, 200), babul))
  const own = (await projectAs(hr, id)).tasks.find(
    ({ assignee }) => assignee?.code === codeOf(8)
  )!
  const back = { message: "I need help" }
  expect(await statusOf(8, "POST", `/tasks/${own.id}/hand-back`, back)).toBe(
    204
  )
  const after = (await projectAs(hr, id)).tasks.find((one) => one.id === own.id)
  expect(after).toMatchObject({ assignee: null, team: "hr" })

  const ofProject = async () =>
    Object.values(await tasksOf(babul))
      .flat()
      .filter(({ project }) => project?.id === id)
  expect((await ofProject()).length).toBeGreaterThan(0)
  await db.delete(userRoles).where(eq(userRoles.userId, userOf(babul)))
  expect(await ofProject()).toEqual([])
  expect(await statusOf(babul, "GET", `/tasks/${own.id}`)).toBe(404)
  const { body } = await send(babul, "GET", "/tasks/waiting")
  const waiting = body as TaskSummary[]
  expect(waiting.filter(({ project }) => project?.id === id)).toEqual([])
  await send(hr, "POST", `/projects/${id}/close`)
})

it("sends one email to each person, also with many urgent tasks", async () => {
  const values = { name: "Rush", description: null, projectId: null }
  const templateId = idOf(await send(farid, "POST", "/templates", values))
  for (const title of ["One", "Two", "Three"]) {
    await addTo(templateId, {
      title,
      doer: "someone",
      person: codeOf(babul),
      priority: "urgent",
    })
  }
  // Addresses at example.com never get emails.
  await db
    .update(users)
    .set({ email: "babul@example.test" })
    .where(eq(users.id, userOf(babul)))
  const before = await db.$count(emails)
  expect((await start(hr, templateId, { name: "Rush" })).status).toBe(201)
  expect((await db.$count(emails)) - before).toBe(1)
})

it("never starts with overdue tasks", async () => {
  const id = idOf(await startFor(babul, "joining", addDays(today, -5)))
  const { tasks } = await projectAs(hr, id)
  const dates = tasks.map(({ dueOn }) => dueOn!).sort()
  expect(dates[0]).toBe(today)
  expect(dates.at(-1)).toBe(addDays(today, 25))
})

it("gives the tasks of someone who leaves to HR instead", async () => {
  await giveRole(db, dipu, "it")
  const accounts = (project: ProjectDetails) =>
    project.tasks.find(({ title }) => title.startsWith("Close their email"))
  const babuls = await projectAs(hr, idOf(await startFor(babul)))
  expect(accounts(babuls)).toMatchObject({ team: "it", assignee: null })
  // Dipu is the only one in IT.
  const dipus = await projectAs(hr, idOf(await startFor(dipu)))
  expect(accounts(dipus)?.team).toBe("hr")
  const farids = await projectAs(hr, idOf(await startFor(farid)))
  expect(
    farids.tasks.find(({ title }) => title === "Close the office accounts")
  ).toMatchObject({ team: "hr", assignee: null })
})

it("keeps it from someone in HR who leaves", async () => {
  expect((await startFor(hr)).status).toBe(403)
  await giveRole(db, esha, "hr")
  const id = idOf(await startFor(esha))
  expect(await statusOf(esha, "GET", `/projects/${id}`)).toBe(404)
  expect(await statusOf(esha, "POST", `/projects/${id}/close`)).toBe(404)
  const { tasks } = await projectAs(hr, id)
  for (const { id: taskId, assignee } of tasks) {
    const isOwn = assignee?.code === codeOf(esha)
    expect(await statusOf(esha, "GET", `/tasks/${taskId}`)).toBe(
      isOwn ? 200 : 404
    )
  }
  const lists = await tasksOf(esha)
  const seen = Object.values(lists)
    .flat()
    .filter((one) => typeof one === "object" && one.project?.id === id)
  expect(seen.every(({ assignee }) => assignee?.code === codeOf(esha))).toBe(
    true
  )
  // All of HR handles the others.
  const babuls = (await send(esha, "GET", "/projects")).body as ProjectSummary[]
  expect(babuls.map(({ name }) => name)).toContain("leaving NG-0002")
})

it("suggests people who join or leave soon to HR", async () => {
  const [person] = await db
    .update(employees)
    .set({ joiningDate: addDays(today, -3) })
    .where(eq(employees.number, 8))
    .returning()
  await db.insert(statusHistory).values({
    employeeId: person.id,
    effectiveFrom: addDays(today, 11),
    status: "left",
  })
  const expected = async (who: number) =>
    (await send(who, "GET", "/projects/expected")).body as ExpectedPerson[]
  const employee = { code: codeOf(8), fullName: person.fullName }
  expect(await expected(hr)).toMatchObject([
    { employee, kind: "joining", date: addDays(today, -3) },
    { employee, kind: "leaving", date: addDays(today, 10) },
  ])
  expect(await expected(babul)).toEqual([])
  expect(await expected(farid)).toEqual([])
  const id = idOf(await startFor(8, "leaving", addDays(today, 10)))
  expect(await expected(hr)).toHaveLength(1)
  // Closed for that date, it isn't suggested again.
  await send(hr, "POST", `/projects/${id}/close`)
  expect(await expected(hr)).toHaveLength(1)
})
