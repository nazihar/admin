import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import {
  addSampleData,
  noAuth,
  sampleSignIn,
  testIdentify,
} from "../db/sample-data"
import { tasks } from "../db/schema"
import { freshDatabase } from "../db/test-database"
import type {
  NewProject,
  ProjectDetails,
  ProjectSummary,
} from "../shared/projects"
import type { NewTask, TaskDetails, TeamTasks } from "../shared/tasks"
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
const [hr, babul, champa, dipu, esha, farid, , hasan] = [1, 2, 3, 4, 5, 6, 7, 8]
const codeOf = (person: number) => `NG-000${person}`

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

async function start(
  owner: number,
  members: number[],
  values: Partial<NewProject> = {}
) {
  const { status, body } = await send(owner, "POST", "/projects", {
    name: "Move the office",
    description: null,
    members: members.map(codeOf),
    isOpen: false,
    endsOn: null,
    ...values,
  } satisfies NewProject)
  expect(status).toBe(201)
  return (body as { id: string }).id
}

const give = (
  giver: number,
  person: number,
  projectId: string | null,
  values: Partial<NewTask> = {}
) =>
  send(giver, "POST", "/tasks", {
    title: "Pack the boxes",
    details: null,
    person: codeOf(person),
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

async function giveIn(...values: Parameters<typeof give>) {
  const { status, body } = await give(...values)
  expect(status).toBe(201)
  return (body as { id: string }).id
}

const projectAs = async (person: number, id: string) =>
  (await send(person, "GET", `/projects/${id}`)).body as ProjectDetails
const taskAs = async (person: number, id: string) =>
  (await send(person, "GET", `/tasks/${id}`)).body as TaskDetails
const statusOf = async (...values: Parameters<typeof send>) =>
  (await send(...values)).status

describe("who sees a project", () => {
  it("only the owner and the members, also not HR or admins", async () => {
    const id = await start(babul, [champa])
    for (const [person, status] of [
      [babul, 200],
      [champa, 200],
      [dipu, 404],
      [hr, 404],
      [farid, 404],
    ]) {
      expect(await statusOf(person, "GET", `/projects/${id}`)).toBe(status)
      const { body } = await send(person, "GET", "/projects")
      const isListed = (body as ProjectSummary[]).some((one) => one.id === id)
      expect(isListed).toBe(status === 200)
    }
  })

  it("everyone when it is open, but they only read", async () => {
    const id = await start(babul, [champa], { isOpen: true })
    const task = await giveIn(babul, champa, id)
    const seen = await projectAs(dipu, id)
    expect(seen).toMatchObject({
      isMember: false,
      isOwner: false,
      canAddTasks: false,
    })
    expect(seen.tasks).toMatchObject([{ id: task, moves: [] }])
    expect(await taskAs(dipu, task)).toMatchObject({
      canComment: false,
      canEdit: false,
      canChangeSteps: false,
      canAssign: null,
    })
    expect(
      await statusOf(dipu, "POST", `/tasks/${task}/comments`, { message: "Hi" })
    ).toBe(403)
    expect(
      await statusOf(dipu, "POST", `/tasks/${task}/status`, { status: "done" })
    ).toBe(403)
    expect((await give(dipu, dipu, id)).status).toBe(422)
  })
})

describe("tasks in a project", () => {
  it("are seen by every member, who can write on them", async () => {
    const id = await start(babul, [champa, dipu])
    const task = await giveIn(champa, champa, id)
    expect(await taskAs(dipu, task)).toMatchObject({
      canComment: true,
      canEdit: false,
      moves: [],
      project: { id, name: "Move the office", canOpen: true },
    })
    expect(
      await statusOf(dipu, "POST", `/tasks/${task}/comments`, { message: "Hi" })
    ).toBe(204)
  })

  it("are never private", async () => {
    const id = await start(babul, [])
    const inside = await giveIn(babul, babul, id, { isPrivate: true })
    expect((await taskAs(babul, inside)).isPrivate).toBe(false)
    expect(
      await statusOf(babul, "PATCH", `/tasks/${inside}`, { isPrivate: true })
    ).toBe(422)

    const own = await giveIn(babul, babul, null, { isPrivate: true })
    expect(
      await statusOf(babul, "PATCH", `/tasks/${own}`, { projectId: id })
    ).toBe(204)
    expect((await taskAs(babul, own)).isPrivate).toBe(false)
  })

  it("can be changed, moved and given on by the owner", async () => {
    const id = await start(babul, [champa, dipu])
    const task = await giveIn(champa, dipu, id, { needsCheck: true })
    expect(await taskAs(babul, task)).toMatchObject({
      canEdit: true,
      canAssign: "anyone",
      isGiver: false,
    })
    const at = `/tasks/${task}`
    expect(await statusOf(babul, "PATCH", at, { title: "Pack all" })).toBe(204)
    await send(dipu, "POST", `${at}/status`, { status: "to_check" })
    expect(
      await statusOf(babul, "POST", `${at}/status`, { status: "done" })
    ).toBe(204)
  })

  it("aren't checked by the owner who did them for someone else", async () => {
    const id = await start(babul, [champa])
    const task = await giveIn(champa, babul, id, { needsCheck: true })
    expect(await taskAs(babul, task)).toMatchObject({
      moves: ["in_progress", "to_check", "cancelled"],
      canEdit: true,
      canAssign: "anyone",
    })
  })

  it("don't open the project for someone who isn't a member", async () => {
    const id = await start(babul, [])
    const task = await giveIn(babul, dipu, id)
    expect((await taskAs(dipu, task)).project).toEqual({
      id,
      name: "Move the office",
      canOpen: false,
    })
    expect(await statusOf(dipu, "GET", `/projects/${id}`)).toBe(404)
    // Their manager sees that task too, and nothing else of the project.
    const { tasks } = (await send(hasan, "GET", "/tasks/team"))
      .body as TeamTasks
    expect(tasks.map((one) => one.id)).toContain(task)
    expect(await statusOf(hasan, "GET", `/projects/${id}`)).toBe(404)
  })

  it("only go into a project by its members, while it is open", async () => {
    const id = await start(babul, [champa])
    expect((await give(dipu, champa, id)).status).toBe(422)
    const own = await giveIn(dipu, dipu, null)
    expect(
      await statusOf(dipu, "PATCH", `/tasks/${own}`, { projectId: id })
    ).toBe(422)
    expect(await statusOf(champa, "POST", `/projects/${id}/close`)).toBe(403)
    expect(await statusOf(babul, "POST", `/projects/${id}/close`)).toBe(204)
    expect(await statusOf(babul, "POST", `/projects/${id}/close`)).toBe(409)
    expect((await give(champa, champa, id)).status).toBe(422)
    await send(babul, "POST", `/projects/${id}/reopen`)
    expect((await give(champa, champa, id)).status).toBe(201)
  })
})

describe("changing a project", () => {
  it("is for its owner, who can pass it on and keeps working on it", async () => {
    const id = await start(babul, [champa, esha])
    const at = `/projects/${id}`
    expect(await statusOf(champa, "PATCH", at, { name: "Mine" })).toBe(403)
    expect(await statusOf(dipu, "PATCH", at, { name: "Mine" })).toBe(404)
    expect(await statusOf(babul, "PATCH", at, { name: " " })).toBe(422)
    expect(await statusOf(babul, "PATCH", at, { members: ["NG-0007"] })).toBe(
      422
    )
    expect(
      await statusOf(babul, "PATCH", at, {
        name: "Move everything",
        members: [codeOf(champa)],
        owner: codeOf(champa),
      })
    ).toBe(204)
    const seen = await projectAs(babul, id)
    expect(seen).toMatchObject({
      name: "Move everything",
      owner: { code: codeOf(champa) },
      isOwner: false,
      isMember: true,
    })
    expect(seen.members.map(({ code }) => code)).toEqual([codeOf(babul)])
    expect(await statusOf(esha, "GET", at)).toBe(404)
  })

  it("counts what is done, without cancelled tasks", async () => {
    const id = await start(babul, [])
    const [done, cancelled, late] = await Promise.all(
      [1, 2, 3].map(() => giveIn(babul, babul, id))
    )
    await send(babul, "POST", `/tasks/${done}/status`, { status: "done" })
    await send(babul, "POST", `/tasks/${cancelled}/status`, {
      status: "cancelled",
    })
    await db
      .update(tasks)
      .set({ dueOn: "2026-01-04" })
      .where(eq(tasks.id, late))
    const { body } = await send(babul, "GET", "/projects")
    expect(
      (body as ProjectSummary[]).find((one) => one.id === id)?.tasks
    ).toEqual({ done: 1, total: 2, overdue: 1 })
  })
})
