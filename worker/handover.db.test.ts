import { and, eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it } from "vitest"

import {
  addSampleData,
  giveRole,
  noAuth,
  sampleSignIn,
  testIdentify,
} from "../db/sample-data"
import {
  employees,
  jobHistory,
  news,
  statusHistory,
  taskEvents,
  users,
} from "../db/schema"
import { freshDatabase } from "../db/test-database"
import { addDays } from "../shared/leave-days"
import type { ProjectDetails } from "../shared/projects"
import type { NewTask, TaskDetails, TaskSummary } from "../shared/tasks"
import { officeToday } from "../shared/today"
import { createApp } from "./app"
import { handOverWork } from "./handover"

const { db, close } = await freshDatabase()
afterAll(close)
beforeAll(() => addSampleData(db))

const app = createApp({
  connectAuth: noAuth,
  identify: testIdentify,
  openDatabase: () => Promise.resolve({ db, close: () => Promise.resolve() }),
})

// 1 is HR and manages 2, 5 and 8. 5 manages 3 and 6.
const [hr, babul, champa, dipu, esha, farid] = [1, 2, 3, 4, 5, 6]
const codeOf = (person: number) => `NZ-000${person}`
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

const give = async (
  giver: number,
  person: number | null,
  values: Partial<NewTask> = {}
) => {
  const { status, body } = await send(giver, "POST", "/tasks", {
    title: "Count the chairs",
    details: null,
    person: person === null ? null : codeOf(person),
    team: null,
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
  expect(status).toBe(201)
  return (body as { id: string }).id
}
const read = async (person: number, id: string) =>
  (await send(person, "GET", `/tasks/${id}`)).body as TaskDetails
const move = async (person: number, id: string, status: string) =>
  (await send(person, "POST", `/tasks/${id}/status`, { status })).status
const startProject = async (owner: number, members: number[]) => {
  const { body } = await send(owner, "POST", "/projects", {
    name: "Office move",
    description: null,
    members: members.map(codeOf),
    isOpen: false,
    endsOn: null,
  })
  return (body as { id: string }).id
}
const projectAs = async (person: number, id: string) =>
  (await send(person, "GET", `/projects/${id}`)).body as ProjectDetails
const leaves = async (person: number, from: string) => {
  const [{ id }] = await db
    .select({ id: employees.id })
    .from(employees)
    .where(eq(employees.number, person))
  await db
    .insert(statusHistory)
    .values({ employeeId: id, effectiveFrom: from, status: "left" })
  return async () => {
    await db
      .delete(statusHistory)
      .where(
        and(eq(statusHistory.employeeId, id), eq(statusHistory.status, "left"))
      )
  }
}

it("gives the open tasks and projects of someone who left to their manager", async () => {
  await giveRole(db, champa, "it")
  const open = await give(babul, champa)
  await move(champa, open, "in_progress")
  const forManager = await give(esha, champa, { needsCheck: true })
  const hidden = await give(champa, champa, { isPrivate: true, title: "Own" })
  const done = await give(babul, champa)
  await move(champa, done, "done")
  const forTeam = await give(babul, null, { team: "it" })
  await send(champa, "POST", `/tasks/${forTeam}/take`)
  const projectId = await startProject(champa, [esha, babul])

  // Until their last day is over, nothing happens.
  await leaves(champa, addDays(today, 1))
  await handOverWork(db, today)
  expect((await read(babul, open)).assignee?.code).toBe(codeOf(champa))

  const tomorrow = addDays(today, 1)
  await handOverWork(db, tomorrow)
  expect(await read(babul, open)).toMatchObject({
    assignee: { code: codeOf(esha) },
    status: "todo",
  })
  const { events } = await read(babul, open)
  expect(events.at(-1)).toMatchObject({
    kind: "handed_over",
    by: { code: codeOf(champa) },
    assignee: { code: codeOf(esha) },
  })
  expect(await read(esha, forManager)).toMatchObject({
    assignee: { code: codeOf(esha) },
    needsCheck: false,
  })
  const { body } = await send(esha, "GET", "/tasks/waiting")
  const waiting = (body as TaskSummary[]).find((one) => one.id === open)
  expect(waiting?.news).toBe("handed_over")

  expect((await read(babul, done)).assignee?.code).toBe(codeOf(champa))
  expect((await send(esha, "GET", `/tasks/${hidden}`)).status).toBe(404)
  expect(await read(babul, forTeam)).toMatchObject({
    assignee: null,
    team: "it",
  })
  expect(await projectAs(esha, projectId)).toMatchObject({
    owner: { code: codeOf(esha) },
    isOwner: true,
    members: [{ code: codeOf(babul) }],
  })

  const told = await db
    .select({ kind: news.kind, path: news.path })
    .from(news)
    .innerJoin(users, eq(users.id, news.userId))
    .where(eq(users.authUserId, sampleSignIn(esha)))
  // Their private task is nobody else's news.
  expect(told.map(({ path }) => path)).not.toContain(`/tasks/${hidden}`)
  expect(told.map(({ kind }) => kind)).toEqual(
    expect.arrayContaining(["task_handed_over", "project_joined"])
  )

  // The next morning finds nothing more to do.
  const before = await db.$count(taskEvents)
  await handOverWork(db, tomorrow)
  expect(await db.$count(taskEvents)).toBe(before)
})

it("leaves finished work for its check, and repeating work to its doer", async () => {
  const waits = await give(babul, dipu, { needsCheck: true })
  await move(dipu, waits, "to_check")
  const repeats = await give(farid, esha, {
    dueOn: today,
    repeats: "week",
    needsCheck: true,
  })
  const once = await give(farid, esha)
  const comeBack = [await leaves(farid, today), await leaves(dipu, today)]
  await handOverWork(db, today)

  const checking = await read(babul, waits)
  expect(checking).toMatchObject({
    status: "to_check",
    assignee: { code: codeOf(dipu) },
  })
  expect(checking.moves).toContain("done")
  const theirs = await read(esha, repeats)
  expect(theirs).toMatchObject({
    giver: { code: codeOf(esha) },
    needsCheck: false,
    repeats: "week",
  })
  expect(theirs.moves).toContain("cancelled")
  expect((await read(esha, once)).giver.code).toBe(codeOf(farid))
  for (const back of comeBack) await back()
})

it("goes one higher when the manager left too, and to HR without anyone", async () => {
  const task = await give(babul, farid)
  await leaves(farid, today)
  await leaves(esha, today)
  await handOverWork(db, today)
  expect((await read(babul, task)).assignee?.code).toBe(codeOf(hr))
})

it("goes to HR or a member for someone without a manager", async () => {
  const task = await give(babul, dipu)
  const projectId = await startProject(dipu, [babul])
  await db
    .update(jobHistory)
    .set({ managerId: null })
    .where(
      eq(
        jobHistory.employeeId,
        db
          .select({ id: employees.id })
          .from(employees)
          .where(eq(employees.number, dipu))
      )
    )
  await leaves(dipu, today)
  await handOverWork(db, today)
  expect(await read(babul, task)).toMatchObject({ assignee: null, team: "hr" })
  expect(await projectAs(babul, projectId)).toMatchObject({
    owner: { code: codeOf(babul) },
    members: [],
  })
})
