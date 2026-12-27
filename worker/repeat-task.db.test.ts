import { and, eq, ne } from "drizzle-orm"
import { afterAll, beforeAll, expect, it } from "vitest"

import {
  addSampleData,
  noAuth,
  sampleSignIn,
  testIdentify,
} from "../db/sample-data"
import { tasks } from "../db/schema"
import { freshDatabase } from "../db/test-database"
import { addDays } from "../shared/leave-days"
import type { NewTask, TaskDetails, TaskSummary } from "../shared/tasks"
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

// 1 is HR and manages 2, 5 and 8. 5 manages 3 and 6.
const [hr, babul, champa, dipu, esha] = [1, 2, 3, 4, 5]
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
    priority: "normal",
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
/** The one that came after this one. Each test uses a title of its own. */
const nextOf = async (id: string, title: string) => {
  const found = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.title, title), ne(tasks.id, id)))
  expect(found.length).toBeLessThan(2)
  return found.at(0)
}

it("brings back the same task once it is done", async () => {
  const title = "Check the generator"
  const dueOn = addDays(today, 2)
  const id = await give(esha, champa, {
    title,
    dueOn,
    details: "On the roof",
    repeats: "week",
    needsCheck: true,
    priority: "high",
    steps: ["Oil", "Water"],
    followers: [codeOf(babul)],
  })
  expect(await move(champa, id, "to_check")).toBe(204)
  expect(await nextOf(id, title)).toBeUndefined()
  const { steps } = await read(champa, id)
  await send(champa, "PATCH", `/tasks/${id}/steps/${steps[0].id}`, {
    isDone: true,
  })
  expect(await move(esha, id, "done")).toBe(204)

  const next = await nextOf(id, title)
  expect(await read(champa, next!.id)).toMatchObject({
    title,
    details: "On the roof",
    status: "todo",
    dueOn: addDays(dueOn, 7),
    repeats: "week",
    needsCheck: true,
    priority: "high",
    assignee: { code: codeOf(champa) },
    giver: { code: codeOf(esha) },
    steps: [
      { title: "Oil", isDone: false },
      { title: "Water", isDone: false },
    ],
    followers: [{ code: codeOf(babul) }],
    events: [{ kind: "repeated" }],
  })
  // Nobody hears about it before its day.
  for (const person of [champa, babul, esha]) {
    const { body } = await send(person, "GET", "/tasks/waiting")
    expect((body as TaskSummary[]).map((one) => one.id)).not.toContain(next!.id)
  }
  // The done one is over, so doing it again brings no second one.
  expect((await read(champa, id)).repeats).toBeNull()
  expect(await move(esha, id, "todo")).toBe(204)
  expect(await move(esha, id, "done")).toBe(204)
  await nextOf(id, title)
})

it("needs a date to repeat, and starts counting again from a new one", async () => {
  const title = "Water the plants"
  const wrong = await send(hr, "POST", "/tasks", {
    title,
    details: null,
    person: codeOf(hr),
    team: null,
    dueOn: null,
    priority: "normal",
    needsCheck: false,
    isPrivate: true,
    repeats: "month",
    steps: [],
    followers: [],
  })
  expect(wrong).toEqual({
    status: 422,
    body: { error: "invalid", fields: ["dueOn"] },
  })
  const id = await give(hr, hr, { title, dueOn: today, isPrivate: true })
  const change = async (values: object) =>
    (await send(hr, "PATCH", `/tasks/${id}`, values)).status
  expect(await change({ repeats: "day" })).toBe(204)
  expect(await change({ dueOn: null })).toBe(422)
  expect(await change({ dueOn: "9999-12-31" })).toBe(422)
  expect(await change({ repeats: "week", dueOn: addDays(today, 3) })).toBe(204)
  expect(await move(hr, id, "done")).toBe(204)
  const next = await nextOf(id, title)
  expect(next).toMatchObject({ dueOn: addDays(today, 10), isPrivate: true })
  await send(hr, "PATCH", `/tasks/${next!.id}`, { repeats: null })
  expect(await move(hr, next!.id, "done")).toBe(204)
  const all = await db.select().from(tasks).where(eq(tasks.title, title))
  expect(all).toHaveLength(2)
})

it("doesn't come back when it is cancelled, or its project is closed", async () => {
  const values = { dueOn: today, repeats: "week" } as const
  const cancelled = await give(hr, dipu, { ...values, title: "Cancelled" })
  expect(await move(hr, cancelled, "cancelled")).toBe(204)
  expect(await nextOf(cancelled, "Cancelled")).toBeUndefined()

  const project = await send(hr, "POST", "/projects", {
    name: "Office move",
    description: null,
    members: [],
    isOpen: false,
    endsOn: null,
  })
  const projectId = (project.body as { id: string }).id
  const inIt = await give(hr, dipu, { ...values, title: "In it", projectId })
  await send(hr, "POST", `/projects/${projectId}/close`)
  expect(await move(dipu, inIt, "done")).toBe(204)
  expect(await nextOf(inIt, "In it")).toBeUndefined()
})

it("waits for anyone in the team again", async () => {
  const title = "Check the backups"
  const id = await give(babul, null, {
    title,
    team: "hr",
    dueOn: today,
    repeats: "month",
  })
  expect(await move(hr, id, "done")).toBe(204)
  expect(await nextOf(id, title)).toMatchObject({
    team: "hr",
    assigneeId: null,
  })
})

it("keeps the check for the team when whoever gave it does it once", async () => {
  const title = "Count the stationery"
  const id = await give(hr, null, {
    title,
    team: "hr",
    dueOn: today,
    repeats: "week",
    needsCheck: true,
  })
  expect(await move(hr, id, "done")).toBe(204)
  expect(await nextOf(id, title)).toMatchObject({
    assigneeId: null,
    needsCheck: true,
  })
})
