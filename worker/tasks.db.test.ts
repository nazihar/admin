import { eq, inArray } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import {
  addSampleData,
  noAuth,
  sampleSignIn,
  testIdentify,
} from "../db/sample-data"
import {
  employees,
  holidays,
  leaveRequests,
  leaveTypes,
  requests,
  statusHistory,
  tasks,
  users,
} from "../db/schema"
import { freshDatabase } from "../db/test-database"
import { addDays } from "../shared/leave-days"
import type {
  NewTask,
  OwnTasks,
  TaskDay,
  TaskDetails,
  TaskLists,
  TaskSummary,
  TeamTasks,
} from "../shared/tasks"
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
const today = officeToday()
const codeOf = (person: number) => `NG-000${person}`

async function send(
  person: number,
  method: string,
  path: string,
  body?: unknown
) {
  const response = await app.request(
    `/api/tasks${path}`,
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

const task = (values: Partial<NewTask>): NewTask => ({
  title: "Count the chairs",
  details: null,
  person: null,
  team: null,
  dueOn: null,
  priority: "medium",
  needsCheck: false,
  isPrivate: false,
  repeats: null,
  projectId: null,
  steps: [],
  followers: [],
  ...values,
})
async function give(
  giver: number,
  person: number | null,
  values: Partial<NewTask> = {}
) {
  const answer = await send(
    giver,
    "POST",
    "",
    task({ person: person === null ? null : codeOf(person), ...values })
  )
  expect(answer.status).toBe(201)
  return (answer.body as { id: string }).id
}
const read = async (person: number, id: string) =>
  (await send(person, "GET", `/${id}`)).body as TaskDetails
const lists = async (person: number) =>
  (await send(person, "GET", "")).body as TaskLists
const waiting = async (person: number) =>
  (await send(person, "GET", "/waiting")).body as TaskSummary[]
const newsOf = async (person: number, id: string) =>
  (await waiting(person)).find((one) => one.id === id)?.news
const statusOf = async (person: number, path: string, body?: unknown) =>
  (await send(person, "POST", path, body)).status
const move = (
  person: number,
  id: string,
  status: string,
  message: string | null = null
) => statusOf(person, `/${id}/status`, { status, message })

/** As the page does when someone opens it. */
async function open(person: number, id: string) {
  const event = (await read(person, id)).events.at(-1)!.id
  expect(await statusOf(person, `/${id}/seen`, { event })).toBe(204)
}

/** Whoever can open a task, of everyone. */
async function readers(id: string) {
  const can: number[] = []
  for (const person of [hr, babul, champa, dipu, esha, farid]) {
    const { status } = await send(person, "GET", `/${id}`)
    if (status === 200) can.push(person)
    else expect(status).toBe(404)
  }
  return can
}

describe("who sees a task", () => {
  it("is seen by the giver, the person, followers and the person's manager", async () => {
    const id = await give(babul, champa, { followers: [codeOf(dipu)] })
    expect(await readers(id)).toEqual([babul, champa, dipu, esha])
    const inTeam = (await send(esha, "GET", "/team")).body as TeamTasks
    expect(inTeam.people.map(({ code }) => code)).toEqual([
      codeOf(champa),
      codeOf(farid),
    ])
    expect(inTeam.tasks.map((one) => one.id)).toContain(id)
  })

  it("keeps a private task from the manager, HR and admins", async () => {
    const id = await give(champa, champa, { isPrivate: true })
    expect(await readers(id)).toEqual([champa])
    const inTeam = (await send(esha, "GET", "/team")).body as TeamTasks
    expect(inTeam.tasks.map((one) => one.id)).not.toContain(id)

    const shared = await give(champa, champa)
    expect(await readers(shared)).toEqual([champa, esha])
  })

  it("makes only someone's own task private", async () => {
    const id = await give(babul, champa, { isPrivate: true })
    expect((await read(champa, id)).isPrivate).toBe(false)
    const answer = await send(babul, "PATCH", `/${id}`, { isPrivate: true })
    expect(answer.status).toBe(422)
  })

  it("refuses every change by someone who can't see it", async () => {
    const id = await give(babul, champa, { steps: ["One"] })
    const [step] = (await read(champa, id)).steps
    const answers = await Promise.all([
      send(dipu, "PATCH", `/${id}`, { title: "Other" }),
      send(dipu, "POST", `/${id}/status`, { status: "done" }),
      send(dipu, "POST", `/${id}/assign`, {
        person: codeOf(dipu),
        team: null,
      }),
      send(dipu, "POST", `/${id}/take`),
      send(dipu, "POST", `/${id}/hand-back`, { message: "No" }),
      send(dipu, "POST", `/${id}/comments`, { message: "Hi" }),
      send(dipu, "POST", `/${id}/steps`, { title: "Two" }),
      send(dipu, "PATCH", `/${id}/steps/${step.id}`, { isDone: true }),
      send(dipu, "DELETE", `/${id}/steps/${step.id}`),
      send(dipu, "POST", `/${id}/seen`, { event: 1 }),
      send(dipu, "POST", `/${id}/unfollow`),
    ])
    expect(answers.map(({ status }) => status)).toEqual(answers.map(() => 404))
  })

  it("lets a follower only read and write, and stop following", async () => {
    const id = await give(babul, champa, { followers: [codeOf(dipu)] })
    expect(await read(dipu, id)).toMatchObject({
      moves: [],
      canEdit: false,
      canChangeSteps: false,
      canAssign: null,
      canHandBack: false,
      canUnfollow: true,
    })
    expect(await move(dipu, id, "done")).toBe(403)
    expect(await statusOf(dipu, `/${id}/steps`, { title: "Two" })).toBe(403)
    const edit = await send(dipu, "PATCH", `/${id}`, { title: "Other" })
    expect(edit.status).toBe(403)
    expect(await statusOf(dipu, `/${id}/comments`, { message: "Hi" })).toBe(204)
    expect((await lists(dipu)).following.map((one) => one.id)).toContain(id)
    expect(await statusOf(dipu, `/${id}/unfollow`)).toBe(204)
    expect(await readers(id)).toEqual([babul, champa, esha])
  })
})

describe("giving a task", () => {
  it("needs exactly one of a person and a team", async () => {
    const wrong = [
      task({}),
      task({ person: codeOf(champa), team: "it" }),
      // Someone who left, and someone who doesn't exist.
      task({ person: "NG-0007" }),
      task({ person: "NG-0404" }),
      task({ person: codeOf(champa), title: " " }),
      task({ person: codeOf(champa), followers: ["NG-0007"] }),
    ]
    for (const body of wrong) {
      expect((await send(babul, "POST", "", body)).status).toBe(422)
    }
  })

  it("puts it in the right lists, with its steps", async () => {
    const id = await give(babul, champa, {
      title: "Order the desks",
      dueOn: today,
      priority: "high",
      steps: ["Measure", "Order"],
    })
    const [mine] = (await lists(champa)).mine.filter((one) => one.id === id)
    expect(mine).toMatchObject({
      title: "Order the desks",
      status: "todo",
      dueOn: today,
      priority: "high",
      giver: { code: codeOf(babul) },
      steps: { done: 0, total: 2 },
      isMine: true,
      isGiver: false,
      moves: ["in_progress", "done"],
    })
    expect((await lists(babul)).given.map((one) => one.id)).toContain(id)
    expect((await lists(babul)).mine.map((one) => one.id)).not.toContain(id)

    const [step] = (await read(champa, id)).steps
    const path = `/${id}/steps/${step.id}`
    await send(champa, "PATCH", path, { isDone: true })
    expect((await read(babul, id)).steps[0].isDone).toBe(true)
    expect((await send(babul, "DELETE", path)).status).toBe(204)
    expect((await send(babul, "DELETE", path)).status).toBe(404)
    // The answer names the new step, so it can be ticked right away.
    const added = await send(champa, "POST", `/${id}/steps`, { title: "Pay" })
    expect(added.status).toBe(201)
    expect(added.body).toEqual({
      id: (await read(champa, id)).steps.at(-1)?.id,
    })
    // A step of one task can't be changed through another.
    const other = await give(champa, champa)
    const [left] = (await read(champa, id)).steps
    expect(
      (await send(champa, "DELETE", `/${other}/steps/${left.id}`)).status
    ).toBe(404)
  })

  it("lets only the giver change it, and the date with it", async () => {
    const id = await give(babul, champa)
    const change = { dueOn: addDays(today, 3), title: "Count the desks" }
    expect((await send(champa, "PATCH", `/${id}`, change)).status).toBe(403)
    expect((await send(esha, "PATCH", `/${id}`, change)).status).toBe(403)
    expect((await send(babul, "PATCH", `/${id}`, change)).status).toBe(204)
    expect((await send(babul, "PATCH", `/${id}`, change)).status).toBe(409)
    const { events, ...changed } = await read(champa, id)
    expect(changed).toMatchObject(change)
    expect(events.at(-1)).toMatchObject({
      kind: "changed",
      changed: ["title", "dueOn"],
    })
  })
})

describe("doing a task", () => {
  it("goes from to do to done, and opens again", async () => {
    const id = await give(babul, champa)
    expect(await move(esha, id, "in_progress")).toBe(403)
    expect(await move(champa, id, "in_progress")).toBe(204)
    expect(await move(champa, id, "in_progress")).toBe(409)
    expect(await move(champa, id, "cancelled")).toBe(409)
    expect(await move(champa, id, "done")).toBe(204)
    expect((await read(babul, id)).closedAt).not.toBeNull()
    expect(await newsOf(babul, id)).toBe("done")
    expect(await move(champa, id, "todo")).toBe(204)
    expect((await read(babul, id)).closedAt).toBeNull()
    expect(await move(babul, id, "cancelled")).toBe(204)
    expect(await move(champa, id, "todo")).toBe(409)
    expect(await move(babul, id, "todo")).toBe(204)
    expect((await read(babul, id)).events.map(({ kind }) => kind)).toEqual([
      "created",
      "started",
      "done",
      "reopened",
      "cancelled",
      "reopened",
    ])
  })

  it("is checked by the giver when they asked for that", async () => {
    const id = await give(babul, champa, { needsCheck: true })
    expect((await read(champa, id)).moves).toEqual(["in_progress", "to_check"])
    expect(await move(champa, id, "done")).toBe(409)
    expect(await move(champa, id, "to_check")).toBe(204)
    const [toCheck] = (await waiting(babul)).filter((one) => one.id === id)
    expect(toCheck).toMatchObject({ status: "to_check", isGiver: true })

    expect(await move(babul, id, "in_progress")).toBe(422)
    expect(await move(babul, id, "in_progress", "Two are missing")).toBe(204)
    expect(await newsOf(champa, id)).toBe("sent_back")
    await move(champa, id, "to_check")
    expect(await move(babul, id, "done")).toBe(204)
    // Nobody opens again what someone else checked.
    expect((await read(champa, id)).moves).toEqual([])
    expect(await move(champa, id, "todo")).toBe(409)
  })

  it("has no check for someone's own task", async () => {
    const id = await give(champa, champa, { needsCheck: true })
    expect(await move(champa, id, "done")).toBe(204)
  })

  it("can be handed back with a reason", async () => {
    const id = await give(babul, champa, { needsCheck: true })
    expect(await statusOf(champa, `/${id}/hand-back`, { message: " " })).toBe(
      422
    )
    const reason = { message: "I'm in the field" }
    expect(await statusOf(babul, `/${id}/hand-back`, reason)).toBe(403)
    expect(await statusOf(champa, `/${id}/hand-back`, reason)).toBe(204)
    expect(await newsOf(babul, id)).toBe("handed_back")
    expect(await read(babul, id)).toMatchObject({
      assignee: { code: codeOf(babul) },
      isMine: true,
      needsCheck: false,
    })
    expect((await lists(champa)).following.map((one) => one.id)).toContain(id)
  })
})

describe("giving it to someone else", () => {
  const to = (person: number) => ({ person: codeOf(person), team: null })

  it("lets a manager choose someone in their own team", async () => {
    const id = await give(babul, champa)
    await move(champa, id, "in_progress")
    expect(await statusOf(champa, `/${id}/assign`, to(farid))).toBe(403)
    expect(await statusOf(esha, `/${id}/assign`, to(dipu))).toBe(422)
    expect(
      await statusOf(esha, `/${id}/assign`, { person: null, team: "it" })
    ).toBe(422)
    expect(await statusOf(esha, `/${id}/assign`, to(champa))).toBe(409)
    expect(await statusOf(esha, `/${id}/assign`, to(farid))).toBe(204)
    expect(await read(farid, id)).toMatchObject({
      status: "todo",
      isMine: true,
      news: "assigned",
    })
    // Whoever had it before still sees it.
    expect(await newsOf(champa, id)).toBe("assigned")
  })

  it("lets the giver choose anyone, and ends a private task's privacy", async () => {
    const id = await give(champa, champa, { isPrivate: true })
    expect(await statusOf(champa, `/${id}/assign`, to(dipu))).toBe(204)
    expect(await read(dipu, id)).toMatchObject({ isPrivate: false })
    await move(champa, id, "cancelled")
    expect(await statusOf(champa, `/${id}/assign`, to(babul))).toBe(409)
  })
})

describe("a task for HR or IT", () => {
  it("waits until someone in the team takes it", async () => {
    const id = await give(champa, null, { team: "hr" })
    expect(await readers(id)).toEqual([hr, champa])
    expect((await waiting(hr)).map((one) => one.id)).toContain(id)
    expect(await statusOf(champa, `/${id}/take`)).toBe(403)
    expect(await statusOf(hr, `/${id}/take`)).toBe(204)
    expect(await statusOf(hr, `/${id}/take`)).toBe(409)
    expect(await read(champa, id)).toMatchObject({
      assignee: { code: codeOf(hr) },
      team: "hr",
    })
    // Handed back, it waits for the team again.
    await statusOf(hr, `/${id}/hand-back`, { message: "Someone else please" })
    expect((await read(hr, id)).canTake).toBe(true)
  })

  it("is taken by whoever starts on it, and IT's goes to HR without IT", async () => {
    const id = await give(champa, null, { team: "it" })
    expect(await move(hr, id, "in_progress")).toBe(204)
    expect(await read(hr, id)).toMatchObject({
      assignee: { code: codeOf(hr) },
      status: "in_progress",
    })
  })

  it("is not taken when the giver cancels it", async () => {
    const id = await give(hr, null, { team: "hr" })
    expect(await move(hr, id, "cancelled")).toBe(204)
    expect((await read(hr, id)).assignee).toBeNull()
  })
})

it("goes on without a giver who can't sign in anymore", async () => {
  const id = await give(babul, champa, { needsCheck: true })
  const isBabul = eq(users.authUserId, sampleSignIn(babul))
  const setGone = (disabledAt: Date | null) =>
    db.update(users).set({ disabledAt }).where(isBabul)
  await setGone(new Date())
  expect(await read(champa, id)).toMatchObject({
    canHandBack: false,
    moves: ["in_progress", "done"],
  })
  expect(
    await statusOf(champa, `/${id}/hand-back`, { message: "Please" })
  ).toBe(403)
  expect(await move(champa, id, "done")).toBe(204)
  await setGone(null)
})

it("keeps a team's task with the team", async () => {
  // Hasan and Babul report to Ayesha, who is HR.
  const id = await give(champa, null, { team: "hr" })
  await statusOf(hr, `/${id}/take`)
  // The giver chooses a person, and then it isn't the team's anymore.
  await statusOf(champa, `/${id}/assign`, { person: codeOf(babul), team: null })
  expect((await read(babul, id)).team).toBeNull()

  const own = await give(hr, null, { team: "hr", needsCheck: true })
  await statusOf(hr, `/${own}/take`)
  expect((await read(hr, own)).needsCheck).toBe(false)
  const answer = await send(hr, "PATCH", `/${own}`, { isPrivate: true })
  expect(answer.status).toBe(422)
})

it("keeps a follower who left when the list changes", async () => {
  const id = await give(babul, champa, { followers: [codeOf(dipu)] })
  const [person] = await db
    .select()
    .from(employees)
    .where(eq(employees.number, dipu))
  const [left] = await db
    .insert(statusHistory)
    .values({
      employeeId: person.id,
      effectiveFrom: today,
      status: "left",
      leavingReason: "Sample reason",
    })
    .returning()
  const followers = [codeOf(dipu), codeOf(farid)]
  const answer = await send(babul, "PATCH", `/${id}`, { followers })
  expect(answer.status).toBe(204)
  expect((await read(babul, id)).followers).toHaveLength(2)
  await db.delete(statusHistory).where(eq(statusHistory.id, left.id))
})

it("leaves out old finished tasks until someone asks for them", async () => {
  const [{ id: givenBy }] = await db
    .select({ id: users.id })
    .from(users)
    .innerJoin(employees, eq(employees.id, users.employeeId))
    .where(eq(employees.code, codeOf(farid)))
  const [{ id: assigneeId }] = await db
    .select({ id: employees.id })
    .from(employees)
    .where(eq(employees.code, codeOf(champa)))
  const added = await db
    .insert(tasks)
    .values(
      Array.from({ length: 101 }, (_, index) => ({
        title: index === 100 ? "Sample secret" : "Sample old task",
        status: "done" as const,
        assigneeId,
        givenBy,
        isPrivate: index === 100,
        closedAt: new Date(Date.now() - (40 + index) * 86_400_000),
      }))
    )
    .returning({ id: tasks.id, title: tasks.title })
  const old = new Set(added.map(({ id }) => id))
  const oldIn = (list: TaskSummary[]) =>
    list.filter(({ id }) => old.has(id)).length

  const lists = async (path: string) =>
    (await send(champa, "GET", path)).body as OwnTasks
  const latest = await lists("")
  expect(latest.hasOlder).toBe(true)
  expect(oldIn(latest.mine)).toBeLessThan(101)
  const all = await lists("?all")
  expect(all.hasOlder).toBe(false)
  expect(oldIn(all.mine)).toBe(101)

  // The manager still doesn't see the private one, however old it is.
  const team = async (path: string) =>
    (await send(esha, "GET", path)).body as TeamTasks
  const recent = await team("/team")
  expect(recent.hasOlder).toBe(true)
  expect(oldIn(recent.tasks)).toBe(0)
  const everything = await team("/team?all")
  expect(everything.hasOlder).toBe(false)
  expect(oldIn(everything.tasks)).toBe(100)

  await db.delete(tasks).where(inArray(tasks.id, [...old]))
})

describe("the bell", () => {
  it("keeps what came while someone was reading", async () => {
    const id = await give(babul, champa)
    const event = (await read(champa, id)).events.at(-1)!.id
    await statusOf(babul, `/${id}/comments`, { message: "Stop" })
    await statusOf(champa, `/${id}/seen`, { event })
    expect(await newsOf(champa, id)).toBe("comment")
    await open(champa, id)
    // An older page doesn't bring it back.
    await statusOf(champa, `/${id}/seen`, { event })
    expect(await newsOf(champa, id)).toBeUndefined()
  })

  it("shows a new task until it is opened, and then when it is due", async () => {
    const id = await give(babul, champa, { dueOn: addDays(today, 5) })
    expect(await newsOf(champa, id)).toBe("created")
    expect(await newsOf(babul, id)).toBeUndefined()
    await open(champa, id)
    expect(await newsOf(champa, id)).toBeUndefined()

    await send(babul, "PATCH", `/${id}`, { dueOn: today })
    expect(await newsOf(champa, id)).toBe("changed")
    await open(champa, id)
    expect(await newsOf(champa, id)).toBeNull()
    await move(champa, id, "done")
    expect(await newsOf(champa, id)).toBeUndefined()
  })

  it("tells whoever is named in a comment, and lets them open it", async () => {
    const id = await give(babul, champa)
    await statusOf(champa, `/${id}/comments`, {
      message: "@Dipu do you know?",
      mentions: [codeOf(dipu)],
    })
    expect(await newsOf(dipu, id)).toBe("mentioned")
    expect(await newsOf(babul, id)).toBe("comment")
    expect((await read(dipu, id)).followers).toHaveLength(1)
    // It doesn't come back after they stop following.
    await statusOf(dipu, `/${id}/unfollow`)
    expect(await newsOf(dipu, id)).toBeUndefined()
  })
})

it("says when a day doesn't suit someone", async () => {
  // Fridays and Saturdays are the weekend.
  let friday = addDays(today, 7)
  while (new Date(`${friday}T00:00:00Z`).getUTCDay() !== 5) {
    friday = addDays(friday, 1)
  }
  const [sunday, monday] = [addDays(friday, 2), addDays(friday, 3)]
  await db.insert(holidays).values({ date: monday, name: "Sample day" })
  const [person] = await db
    .select()
    .from(employees)
    .where(eq(employees.number, champa))
  const [type] = await db.select().from(leaveTypes).limit(1)
  const [{ id: requestId }] = await db
    .insert(requests)
    .values({ employeeId: person.id, kind: "leave", before: {}, after: {} })
    .returning()
  await db.insert(leaveRequests).values({
    requestId,
    typeId: type.id,
    startsOn: sunday,
    endsOn: sunday,
    daysByYear: {},
  })

  const day = async (date: string, giver = champa) =>
    (await send(giver, "GET", `/day?person=${codeOf(champa)}&date=${date}`))
      .body as TaskDay
  expect(await day(friday)).toEqual({ dayOff: "Weekend", isAway: false })
  expect(await day(monday)).toEqual({ dayOff: "Sample day", isAway: false })
  // Only approved leave counts.
  expect(await day(sunday)).toEqual({ dayOff: null, isAway: false })
  const [{ decidedBy }] = await db
    .select({ decidedBy: users.id })
    .from(users)
    .limit(1)
  await db
    .update(requests)
    .set({ status: "approved", decidedBy, decidedAt: new Date() })
  expect(await day(sunday)).toEqual({ dayOff: null, isAway: true })
  expect((await day(sunday, esha)).isAway).toBe(true)
  // Dipu is in another team, and doesn't see it on the calendar either.
  expect((await day(sunday, dipu)).isAway).toBe(false)
})
