import { eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it } from "vitest"

import {
  addSampleData,
  sampleSignIn,
  noAuth,
  testIdentify,
} from "../db/sample-data"
import { employees, statusHistory, userRoles, users } from "../db/schema"
import { freshDatabase } from "../db/test-database"
import type {
  Checklist,
  Checklists,
  TaskDetails,
  WaitingTask,
} from "../shared/checklists"
import { officeToday } from "../shared/today"
import { addDays } from "../shared/leave-days"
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

const start = (person: string, kind = "leaving", date = addDays(today, 30)) =>
  send(hr, "POST", "/checklists", { person, kind, date })
const read = async (id: string) =>
  (await send(hr, "GET", `/checklists/${id}`)).body as Checklist
const all = async () =>
  (await send(hr, "GET", "/checklists")).body as Checklists
const waitingFor = async (person: number) =>
  (await send(person, "GET", "/checklist-tasks")).body as WaitingTask[]
const idOf = ({ body }: { body: unknown }) => (body as { id: string }).id

let id = ""

it("copies the usual tasks, with a person and a day for each", async () => {
  const usual = {
    kind: "leaving",
    title: "Close the accounts",
    details: "Email too",
    days: 1,
    doer: "someone",
    person: "NZ-0006",
  }
  await send(hr, "POST", "/usual-tasks", usual)
  const answer = await start("NZ-0003")
  expect(answer.status).toBe(201)
  id = idOf(answer)

  const { tasks, ...summary } = await read(id)
  expect(summary).toMatchObject({
    employee: { code: "NZ-0003", fullName: "Champa Testwala" },
    kind: "leaving",
    done: 0,
    total: tasks.length,
    isCancelled: false,
  })
  const task = (title: string) => tasks.find((one) => one.title === title)
  expect(task("Close the accounts")).toMatchObject({
    details: "Email too",
    dueOn: addDays(today, 31),
    assignee: { code: "NZ-0006" },
  })
  expect(task("Agree who takes over their work")).toMatchObject({
    dueOn: addDays(today, 16),
    assignee: { code: "NZ-0005" },
  })
  expect(task("Hand over your work and files")?.assignee?.code).toBe("NZ-0003")
  expect(task("Work out the final payment")?.assignee).toBeNull()
})

it("gives a task to HR when the usual person is the one who leaves", async () => {
  const farid = await read(idOf(await start("NZ-0006")))
  expect(
    farid.tasks.find(({ title }) => title === "Close the accounts")?.assignee
  ).toBeNull()
  expect((await start("NZ-0001")).status).toBe(403)
})

it("refuses a second open checklist of the same kind", async () => {
  expect(await start("NZ-0003")).toEqual({
    status: 409,
    body: { error: "already_pending", fields: ["person"] },
  })
  expect((await start("NZ-0404")).status).toBe(422)
})

it("is for HR only", async () => {
  const [{ id: taskId }] = (await read(id)).tasks
  for (const person of others) {
    const answers = [
      await send(person, "GET", "/checklists"),
      await send(person, "GET", `/checklists/${id}`),
      await send(person, "POST", "/checklists", {
        person: "NZ-0002",
        kind: "leaving",
        date: today,
      }),
      await send(person, "PATCH", `/checklists/${id}`, { date: today }),
      await send(person, "POST", `/checklists/${id}/cancel`),
      await send(person, "POST", `/checklists/${id}/tasks`, {
        title: "Other",
        details: null,
        dueOn: today,
        person: null,
      }),
      await send(person, "PATCH", `/checklist-tasks/${taskId}`, {
        title: "Other",
      }),
      await send(person, "DELETE", `/checklist-tasks/${taskId}`),
    ]
    expect(answers.map(({ status }) => status)).toEqual(answers.map(() => 403))
  }
})

it("shows people only their own tasks", async () => {
  const champa = (await waitingFor(3)).map(({ title }) => title)
  expect(champa).toEqual(["Hand over your work and files"])
  expect(await waitingFor(2)).toEqual([])
  expect((await waitingFor(hr)).length).toBeGreaterThan(3)

  const { tasks } = await read(id)
  for (const { id: taskId, assignee } of tasks) {
    const answer = await send(3, "GET", `/checklist-tasks/${taskId}`)
    const isOwn = assignee?.code === "NZ-0003"
    expect(answer.status).toBe(isOwn ? 200 : 404)
    if (isOwn) {
      expect((answer.body as TaskDetails).checklistId).toBeUndefined()
    } else {
      expect(
        (await send(3, "POST", `/checklist-tasks/${taskId}/done`)).status
      ).toBe(404)
    }
  }
})

it("finishes a task and opens it again", async () => {
  const [{ id: taskId }] = await waitingFor(3)
  expect(
    (await send(3, "POST", `/checklist-tasks/${taskId}/done`)).status
  ).toBe(204)
  expect(
    (await send(3, "POST", `/checklist-tasks/${taskId}/done`)).status
  ).toBe(409)
  expect(await waitingFor(3)).toEqual([])
  const done = (await send(hr, "GET", `/checklist-tasks/${taskId}`))
    .body as TaskDetails
  expect(done.doneBy).toEqual({ name: "Champa Testwala", code: "NZ-0003" })
  expect(done.checklistId).toBe(id)
  // A finished task stays as it was.
  expect(
    (await send(hr, "PATCH", `/checklist-tasks/${taskId}`, { title: "Other" }))
      .status
  ).toBe(409)
  expect((await send(hr, "DELETE", `/checklist-tasks/${taskId}`)).status).toBe(
    409
  )

  expect(
    (await send(3, "POST", `/checklist-tasks/${taskId}/reopen`)).status
  ).toBe(204)
  expect(await waitingFor(3)).toHaveLength(1)
})

it("moves only the tasks that aren't done", async () => {
  const [{ id: taskId, dueOn }] = await waitingFor(5)
  await send(5, "POST", `/checklist-tasks/${taskId}/done`)
  const before = (await read(id)).tasks
  const date = addDays(today, 40)
  const answer = await send(hr, "PATCH", `/checklists/${id}`, { date })
  expect(answer.status).toBe(204)
  const after = await read(id)
  expect(after.date).toBe(date)
  for (const task of after.tasks) {
    const old = before.find((one) => one.id === task.id)!
    expect(task.dueOn).toBe(task.id === taskId ? dueOn : addDays(old.dueOn, 10))
  }
})

it("adds, changes and removes a task", async () => {
  const task = {
    title: "Return the parking card",
    details: null,
    dueOn: addDays(today, -1),
    person: "NZ-0002",
  }
  const path = `/checklists/${id}/tasks`
  expect((await send(hr, "POST", path, task)).status).toBe(204)
  expect((await read(id)).overdue).toBe(1)
  const [added] = await waitingFor(2)

  const change = { person: null, dueOn: today }
  expect(
    (await send(hr, "PATCH", `/checklist-tasks/${added.id}`, change)).status
  ).toBe(204)
  expect(await waitingFor(2)).toEqual([])
  expect((await read(id)).overdue).toBe(0)

  expect(
    (await send(hr, "DELETE", `/checklist-tasks/${added.id}`)).status
  ).toBe(204)
  expect((await send(hr, "GET", `/checklist-tasks/${added.id}`)).status).toBe(
    404
  )
  // Someone who has left can't get a task.
  const left = { ...task, person: "NZ-0007" }
  expect((await send(hr, "POST", path, left)).status).toBe(422)
})

it("hides the tasks of a cancelled checklist", async () => {
  const [{ id: taskId }] = await waitingFor(3)
  expect((await send(hr, "POST", `/checklists/${id}/cancel`)).status).toBe(204)
  expect(await waitingFor(3)).toEqual([])
  expect(
    (await send(3, "POST", `/checklist-tasks/${taskId}/done`)).status
  ).toBe(409)
  expect((await send(hr, "POST", `/checklists/${id}/cancel`)).status).toBe(409)
  const lists = await all()
  expect(lists.open.map((one) => one.id)).not.toContain(id)
  expect(lists.closed.map((one) => one.id)).toContain(id)
})

it("suggests a checklist for people who join or leave soon", async () => {
  const [champa] = await db
    .update(employees)
    .set({ joiningDate: addDays(today, -3) })
    .where(eq(employees.number, 3))
    .returning()
  await db.insert(statusHistory).values({
    employeeId: champa.id,
    effectiveFrom: addDays(today, 11),
    status: "left",
  })
  const employee = { code: "NZ-0003", fullName: "Champa Testwala" }
  expect((await all()).notStarted).toEqual([
    { employee, kind: "joining", date: addDays(today, -3) },
    { employee, kind: "leaving", date: addDays(today, 10) },
  ])
  await start("NZ-0003")
  expect((await all()).notStarted).toHaveLength(1)
})

it("keeps a checklist about someone in HR from that person", async () => {
  const [esha] = await db
    .select({ id: users.id })
    .from(users)
    .innerJoin(employees, eq(employees.id, users.employeeId))
    .where(eq(employees.number, 5))
  await db.insert(userRoles).values({ userId: esha.id, role: "hr" })
  const own = idOf(await start("NZ-0005"))

  const lists = (await send(5, "GET", "/checklists")).body as Checklists
  expect(lists.open.map((one) => one.id)).not.toContain(own)
  expect((await send(5, "GET", `/checklists/${own}`)).status).toBe(404)
  expect((await send(5, "POST", `/checklists/${own}/cancel`)).status).toBe(404)
  const about = (await waitingFor(5)).filter(
    ({ employee }) => employee.code === "NZ-0005"
  )
  expect(about.map(({ title }) => title)).toEqual([
    "Hand over your work and files",
  ])
  const hrTask = (await read(own)).tasks.find(({ assignee }) => !assignee)!
  expect((await send(5, "GET", `/checklist-tasks/${hrTask.id}`)).status).toBe(
    404
  )
})

it("never starts with overdue tasks", async () => {
  const { tasks, overdue } = await read(
    idOf(await start("NZ-0002", "joining", addDays(today, -5)))
  )
  expect(overdue).toBe(0)
  expect(tasks[0].dueOn).toBe(today)
  expect(tasks.at(-1)?.dueOn).toBe(addDays(today, 25))
})
