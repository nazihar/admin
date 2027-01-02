import { afterAll, beforeAll, describe, expect, it } from "vitest"

import {
  addSampleData,
  giveRole,
  noAuth,
  sampleSignIn,
  testIdentify,
} from "../db/sample-data"
import { freshDatabase } from "../db/test-database"
import { addDays } from "../shared/leave-days"
import type { NewTask } from "../shared/tasks"
import type {
  TemplateDetails,
  Templates,
  TemplateTaskValues,
} from "../shared/templates"
import { officeToday } from "../shared/today"
import { createApp } from "./app"

const itPerson = 4
const { db, close } = await freshDatabase()
afterAll(close)
beforeAll(async () => {
  await addSampleData(db)
  await giveRole(db, itPerson, "it")
})

const app = createApp({
  connectAuth: noAuth,
  identify: testIdentify,
  openDatabase: () => Promise.resolve({ db, close: () => Promise.resolve() }),
})

// 1 is HR and manages 2, 5 and 8. 5 manages 3 and 6. 6 is an admin.
const [hr, babul, champa, esha, farid] = [1, 2, 3, 5, 6]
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
const list = async (person: number) =>
  (await send(person, "GET", "/templates")).body as Templates
const read = async (person: number, id: string) =>
  (await send(person, "GET", `/templates/${id}`)).body as TemplateDetails
const joining = async () =>
  (await list(hr)).all.find(({ kind }) => kind === "joining")!.id

const add = async (person: number, projectId: string | null = null) => {
  const values = { name: "Office move", description: null, projectId }
  return send(person, "POST", "/templates", values)
}
const task = (values: Partial<TemplateTaskValues> = {}) =>
  ({
    title: "Pack the boxes",
    details: null,
    days: -3,
    doer: "self",
    person: null,
    priority: "medium",
    steps: [],
    ...values,
  }) satisfies TemplateTaskValues

describe("who makes templates", () => {
  it("only admins, while everyone uses them", async () => {
    const id = idOf(await add(farid))
    await send(farid, "POST", `/templates/${id}/tasks`, task())
    expect((await list(farid)).canAdd).toBe(true)
    for (const person of [hr, esha, itPerson, babul, champa]) {
      const { all, canAdd } = await list(person)
      expect(canAdd).toBe(false)
      expect(all.find((one) => one.id === id)?.canStart).toBe(true)
      for (const [method, path, body] of [
        [
          "POST",
          "/templates",
          { name: "X", description: null, projectId: null },
        ],
        ["GET", `/templates/${id}`, undefined],
        ["PATCH", `/templates/${id}`, { name: "Other" }],
        ["DELETE", `/templates/${id}`, undefined],
        ["POST", `/templates/${id}/tasks`, task()],
      ] as const) {
        expect(await statusOf(person, method, path, body)).toBe(403)
      }
    }
    expect((await read(farid, id)).canRemove).toBe(true)
  })

  it("admins look after joining and leaving, but only HR starts them", async () => {
    const kinds = ({ all }: Templates) =>
      all
        .filter(({ kind }) => kind)
        .map(({ kind, canStart }) => [kind, canStart])
    expect(kinds(await list(hr))).toEqual([
      ["joining", true],
      ["leaving", true],
    ])
    expect(kinds(await list(farid))).toEqual([
      ["joining", false],
      ["leaving", false],
    ])
    const id = await joining()
    const start = {
      name: "Joining",
      date: today,
      person: codeOf(champa),
      members: [],
      isOpen: false,
    }
    const path = `/templates/${id}/start`
    expect(await statusOf(farid, "POST", path, start)).toBe(403)
    for (const person of [babul, esha, itPerson]) {
      expect(kinds(await list(person))).toEqual([])
      expect(await statusOf(person, "POST", path, start)).toBe(404)
    }

    expect((await read(farid, id)).canRemove).toBe(false)
    expect(await statusOf(farid, "DELETE", `/templates/${id}`)).toBe(403)
    const changes = { description: "For someone new" }
    expect(await statusOf(farid, "PATCH", `/templates/${id}`, changes)).toBe(
      204
    )
  })
})

it("gives the preparing of accounts to IT", async () => {
  const { tasks } = await read(farid, await joining())
  expect(
    tasks.find(({ title }) => title.startsWith("Prepare a computer"))?.doer
  ).toBe("it")
})

it("adds, changes and removes tasks", async () => {
  const id = idOf(await add(farid))
  const path = `/templates/${id}/tasks`
  const someone = { doer: "someone", person: codeOf(babul) } as const
  expect(await statusOf(farid, "POST", path, task({ days: null }))).toBe(204)
  expect(await statusOf(farid, "POST", path, task(someone))).toBe(204)
  expect((await read(farid, id)).tasks).toMatchObject([
    { days: -3, doer: "someone", person: { code: codeOf(babul) } },
    { days: null, doer: "self", person: null },
  ])
  // Who it is comes with "someone" only, and not anyone who has left.
  for (const wrong of [
    { doer: "someone" },
    { doer: "hr", person: codeOf(babul) },
    { doer: "someone", person: codeOf(7) },
    { days: 400 },
  ] as const) {
    expect(await statusOf(farid, "POST", path, task(wrong))).toBe(422)
  }

  const [first, second] = (await read(farid, id)).tasks
  const other = idOf(await add(farid))
  const wrongPlace = `/templates/${other}/tasks/${first.id}`
  expect(await statusOf(farid, "PUT", wrongPlace, task())).toBe(404)
  expect(await statusOf(farid, "DELETE", wrongPlace)).toBe(404)
  const change = task({ title: "Label them", steps: ["Buy labels"] })
  expect(await statusOf(farid, "PUT", `${path}/${first.id}`, change)).toBe(204)
  expect(await statusOf(farid, "DELETE", `${path}/${second.id}`)).toBe(204)
  expect((await read(farid, id)).tasks).toMatchObject([
    { title: "Label them", steps: ["Buy labels"], person: null },
  ])
  expect(await statusOf(farid, "DELETE", `/templates/${id}`)).toBe(204)
  expect(await statusOf(farid, "GET", `/templates/${id}`)).toBe(404)
})

it("copies the tasks of a project, for whoever works on it", async () => {
  const project = {
    name: "Move the office",
    description: null,
    members: [champa, babul].map(codeOf),
    isOpen: true,
    endsOn: addDays(today, 20),
  }
  const projectId = idOf(await send(farid, "POST", "/projects", project))
  const give = (values: Partial<NewTask>) =>
    send(farid, "POST", "/tasks", {
      title: "Task",
      details: null,
      person: null,
      team: null,
      dueOn: null,
      priority: "medium",
      needsCheck: false,
      isPrivate: false,
      repeats: null,
      steps: [],
      followers: [],
      projectId,
      ...values,
    } satisfies NewTask)
  await give({
    title: "A",
    person: codeOf(champa),
    dueOn: addDays(today, 15),
    priority: "high",
    steps: ["One", "Two"],
  })
  await give({ title: "B", person: codeOf(farid), dueOn: addDays(today, 22) })
  await give({ title: "C", team: "it" })
  const cancelled = idOf(await give({ title: "D", person: codeOf(babul) }))
  await send(farid, "POST", `/tasks/${cancelled}/status`, {
    status: "cancelled",
    message: "Not needed",
  })

  // One that came back several times is copied once.
  const weekly = { title: "W", dueOn: today, repeats: "week" } as const
  const first = idOf(await give({ ...weekly, person: codeOf(champa) }))
  await send(champa, "POST", `/tasks/${first}/status`, { status: "done" })

  const copy = await read(farid, idOf(await add(farid, projectId)))
  expect(copy.tasks).toMatchObject([
    { title: "W", days: -20 },
    {
      title: "A",
      days: -5,
      doer: "someone",
      person: { code: codeOf(champa) },
      priority: "high",
      steps: ["One", "Two"],
    },
    { title: "B", days: 2, doer: "self", person: null },
    { title: "C", days: null, doer: "it", person: null },
  ])
  // The admin can read this open project, but doesn't work on it.
  const others = idOf(await send(esha, "POST", "/projects", project))
  expect(await statusOf(farid, "GET", `/projects/${others}`)).toBe(200)
  expect((await add(farid, others)).status).toBe(422)
})
