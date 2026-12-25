import { afterAll, beforeAll, expect, it } from "vitest"

import {
  addSampleData,
  sampleSignIn,
  noAuth,
  testIdentify,
} from "../db/sample-data"
import { freshDatabase } from "../db/test-database"
import type { UsualTask } from "../shared/checklists"
import { createApp } from "./app"

const { db, close } = await freshDatabase()
afterAll(close)
beforeAll(() => addSampleData(db))

const app = createApp({
  connectAuth: noAuth,
  identify: testIdentify,
  openDatabase: () => Promise.resolve({ db, close: () => Promise.resolve() }),
})

const hr = 1
const others = [2, 3, 5, 6]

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

const tasks = async () =>
  (await send(hr, "GET", "/usual-tasks")).body as UsualTask[]
const taskCalled = async (title: string) =>
  (await tasks()).find((task) => task.title === title)!

const laptop = {
  kind: "joining",
  title: "Prepare a laptop",
  details: " ",
  days: -2,
  doer: "someone",
  person: "NZ-0006",
}

it("starts with common tasks, in the order of their days", async () => {
  const all = await tasks()
  expect(new Set(all.map(({ kind }) => kind))).toEqual(
    new Set(["joining", "leaving"])
  )
  const days = all.map((task) => task.days)
  expect(days).toEqual([...days].sort((one, other) => one - other))
})

it("is for HR only", async () => {
  const [{ id }] = await tasks()
  for (const person of others) {
    const answers = [
      await send(person, "GET", "/usual-tasks"),
      await send(person, "POST", "/usual-tasks", laptop),
      await send(person, "PATCH", `/usual-tasks/${id}`, { active: false }),
    ]
    expect(answers.map(({ status }) => status)).toEqual([403, 403, 403])
  }
})

it("adds a task for a certain person, then gives it to HR", async () => {
  expect((await send(hr, "POST", "/usual-tasks", laptop)).status).toBe(204)
  const task = await taskCalled(laptop.title)
  expect(task).toMatchObject({
    details: null,
    days: -2,
    person: { code: "NZ-0006", fullName: "Farid Specimen" },
    active: true,
  })

  const change = { doer: "hr", person: null, active: false }
  const answer = await send(hr, "PATCH", `/usual-tasks/${task.id}`, change)
  expect(answer.status).toBe(204)
  expect(await taskCalled(laptop.title)).toMatchObject(change)
})

it("refuses a task without the right person", async () => {
  const [{ id }] = await tasks()
  const wrong = [
    { person: null },
    { person: "NZ-0404" },
    // Has left.
    { person: "NZ-0007" },
    { doer: "hr" },
  ]
  for (const change of wrong) {
    expect(
      await send(hr, "POST", "/usual-tasks", { ...laptop, ...change })
    ).toEqual({ status: 422, body: { error: "invalid", fields: ["person"] } })
  }
  for (const change of [{ doer: "someone" }, { person: "NZ-0006" }]) {
    const answer = await send(hr, "PATCH", `/usual-tasks/${id}`, change)
    expect(answer.status).toBe(422)
  }
})

it("refuses an unknown task and an empty change", async () => {
  const unknown = "/usual-tasks/00000000-0000-4000-8000-000000000000"
  expect((await send(hr, "PATCH", unknown, { days: 1 })).status).toBe(404)
  const [{ id }] = await tasks()
  expect((await send(hr, "PATCH", `/usual-tasks/${id}`, {})).status).toBe(409)
})
