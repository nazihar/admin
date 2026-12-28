import { and, eq, isNull, like } from "drizzle-orm"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"

import {
  addSampleData,
  giveRole,
  noAuth,
  sampleSignIn,
  testIdentify,
} from "../db/sample-data"
import {
  activityLog,
  attachedFiles,
  employees,
  files,
  jobHistory,
  leaveTypes,
  news,
  officeSettings,
  requests,
  userRoles,
  users,
} from "../db/schema"
import { freshDatabase } from "../db/test-database"
import { encryptedSize } from "../shared/files"
import { addDays } from "../shared/leave-days"
import type { NewsList } from "../shared/notifications"
import type { NewTask } from "../shared/tasks"
import { officeToday } from "../shared/today"
import { findActor } from "./actor"
import { createApp } from "./app"
import { finishAttachedFile } from "./attached-files"
import { changeJob, editPart, saveEmergencyContacts } from "./editing"
import { exportEmployees } from "./export"
import { handOverWork } from "./handover"
import {
  cancelLeave,
  decideLeave,
  enterLeave,
  requestLeave,
} from "./leave-requests"
import { forgetOldNews, settle, tell } from "./news"
import { addNotice, changeNotice, removeNotice } from "./notices"
import {
  decideOfficeRequest,
  sendOfficeRequest,
  startOfficeRequest,
  tellLateOfficeRequests,
  withdrawOfficeRequest,
} from "./office-requests"
import { tellManyReveals } from "./official-ids"
import { addProject, changeProject, closeProject } from "./projects"
import { tellStartedJobs } from "./record-news"
import { tellLateRequests } from "./request-lists"
import { decideProfileChange, suggestChange, withdrawRequest } from "./requests"
import { addTask, commentOnTask, moveTask, takeTask } from "./task-changes"
import { changeUser } from "./users"

const { db, close } = await freshDatabase()
afterAll(close)

const [hr, babul, champa, dipu, manager, admin] = [1, 2, 3, 4, 5, 6]
const today = officeToday()
const codeOf = (person: number) => `NZ-000${person}`
const actor = async (person: number) =>
  (await findActor(db, sampleSignIn(person), today))!
const as = async (person: number, code = codeOf(person)) => ({
  db,
  today,
  actor: await actor(person),
  code,
})
const employeeOf = async (person: number) => (await actor(person)).employeeId!

beforeAll(async () => {
  await addSampleData(db)
  await db.update(officeSettings).set({ leaveStartsOn: "2020-01-01" })
})
beforeEach(async () => {
  await db.delete(news)
})

/** Who has which news now, such as "5 request_sent asked for leave". */
async function told({ isUnread = false } = {}) {
  const rows = await db
    .select({ signIn: users.authUserId, kind: news.kind, text: news.text })
    .from(news)
    .innerJoin(users, eq(users.id, news.userId))
    .where(isUnread ? isNull(news.readAt) : undefined)
    .orderBy(news.id)
  return rows
    .map(
      ({ signIn, kind, text }) =>
        `${signIn!.replace("sample-", "")} ${kind} ${text}`
    )
    .sort()
}
const forget = () => db.delete(news)

const app = createApp({
  connectAuth: noAuth,
  identify: testIdentify,
  openDatabase: () => Promise.resolve({ db, close: () => Promise.resolve() }),
})
const call = (person: number, path: string, body?: unknown) =>
  app.request(
    `/api${path}`,
    {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        "Test-Sign-In": sampleSignIn(person),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    },
    { APP_ENV: "test" }
  )
const listFor = async (person: number, path = "/news") =>
  (await (await call(person, path)).json()) as NewsList

describe("the list", () => {
  const tellMany = async (person: number, count: number) => {
    const who = eq(users.id, (await actor(person)).userId)
    for (let index = 0; index < count; index++) {
      await tell(db, today, who, {
        kind: "task_news",
        by: (await actor(hr)).userId,
        text: "finished a task",
        path: `/tasks/${index}`,
      })
    }
  }

  it("has only a person's own news, and counts what the tray leaves out", async () => {
    await tellMany(champa, 32)
    const list = await listFor(champa)
    expect(list.unread).toBe(32)
    expect(list.news).toHaveLength(30)
    expect(list.news[0]).toMatchObject({
      by: { code: codeOf(hr) },
      path: "/tasks/31",
      isNew: true,
    })
    expect((await listFor(champa, "/news?all")).news).toHaveLength(32)
    expect(await listFor(dipu, "/news?all")).toEqual({ unread: 0, news: [] })
  })

  it("is read by path or at once, never for someone else", async () => {
    await tellMany(champa, 3)
    await tellMany(dipu, 3)
    await call(champa, "/news/read", { path: "/tasks/1" })
    expect((await listFor(champa)).unread).toBe(2)
    await call(champa, "/news/read", { all: true })
    expect((await listFor(champa)).unread).toBe(0)
    expect((await listFor(dipu)).unread).toBe(3)
    expect((await call(champa, "/news/read", {})).status).toBe(422)
  })

  it("makes one of several that nobody read, and forgets old ones", async () => {
    await tellMany(champa, 1)
    await tellMany(champa, 1)
    expect((await listFor(champa)).news).toHaveLength(1)
    await call(champa, "/news/read", { all: true })
    await tellMany(champa, 1)
    expect((await listFor(champa)).news).toHaveLength(2)
    await forgetOldNews(db, new Date(Date.now() + 59 * 24 * 3600 * 1000))
    expect((await listFor(champa)).news).toHaveLength(2)
    await forgetOldNews(db, new Date(Date.now() + 61 * 24 * 3600 * 1000))
    expect((await listFor(champa)).news).toHaveLength(0)
  })

  it("never tells someone whose login is off", async () => {
    const them = eq(users.id, (await actor(dipu)).userId)
    await db.update(users).set({ disabledAt: new Date() }).where(them)
    await tell(db, today, undefined, {
      kind: "notice_new",
      by: null,
      text: "Made-up news",
      path: "/notices/1",
    })
    await db.update(users).set({ disabledAt: null }).where(them)
    const people = await told()
    expect(people.some((one) => one.startsWith("4 "))).toBe(false)
    expect(people.length).toBeGreaterThan(3)
  })
})

describe("leave", () => {
  let days = 20
  const ask = async (person: number, type = "Sick leave") => {
    const [{ id: typeId }] = await db
      .select()
      .from(leaveTypes)
      .where(eq(leaveTypes.name, type))
    // Far enough apart to never fall on the same week.
    let date = addDays(today, (days += 3))
    while ([5, 6].includes(new Date(date).getUTCDay())) {
      date = addDays(date, 1)
    }
    return requestLeave(db, await actor(person), today, {
      typeId,
      startsOn: date,
      endsOn: date,
      halfDay: null,
      note: "Private reason",
    })
  }
  const approve = async (person: number, id: string) =>
    decideLeave(db, await actor(person), id, { approve: true }, today)

  it("goes to the manager, HR, the person, and back to the manager", async () => {
    const id = await ask(champa)
    expect(await told()).toEqual(["5 request_sent asked for leave"])
    const [{ status, detail }] = (await listFor(manager)).news
    expect(status).toBe("pending")
    expect(detail).toMatch(/^Sick leave, /)

    await approve(manager, id)
    expect(await told({ isUnread: true })).toEqual([
      "1 request_second asked for leave, and their manager approved it",
    ])
    // It doesn't say that it waits anymore.
    expect((await listFor(manager)).news[0].status).toBeNull()

    await approve(hr, id)
    expect(await told({ isUnread: true })).toEqual([
      "3 request_answered approved your leave",
      "5 request_final approved the leave of Champa Testwala, which you approved",
    ])
    expect(JSON.stringify(await db.select().from(news))).not.toMatch(/Private/)

    await forget()
    await cancelLeave(db, await actor(champa), id, today)
    expect(await told()).toEqual([
      "1 own_leave_cancelled cancelled their approved leave",
      "5 leave_cancelled cancelled their leave",
    ])
  })

  it("tells HR once when the manager doesn't answer", async () => {
    const id = await ask(champa)
    await db
      .update(requests)
      .set({ createdAt: new Date(Date.now() - 20 * 24 * 3600 * 1000) })
      .where(eq(requests.id, id))
    await tellLateRequests(db, today)
    const late =
      "1 request_unanswered asked for leave, and their manager hasn't answered"
    expect(await told()).toContain(late)
    await call(hr, "/news/read", { all: true })
    await tellLateRequests(db, today)
    expect((await told()).filter((one) => one === late)).toHaveLength(1)

    await withdrawRequest(db, await actor(champa), id)
    expect(await told({ isUnread: true })).toEqual([])
  })

  it("tells the person and their manager what HR enters", async () => {
    const [{ id: typeId }] = await db
      .select()
      .from(leaveTypes)
      .where(eq(leaveTypes.name, "Casual leave"))
    let date = addDays(today, 9)
    while ([5, 6].includes(new Date(date).getUTCDay())) date = addDays(date, 1)
    await enterLeave(await as(hr, codeOf(champa)), {
      typeId,
      startsOn: date,
      endsOn: date,
      halfDay: null,
      note: null,
    })
    expect(await told()).toEqual([
      "3 request_entered entered leave for you",
      "5 team_entered entered leave for Champa Testwala",
    ])
  })

  it("tells HR about a later file, and never the manager", async () => {
    const id = await ask(champa)
    const { userId } = await actor(champa)
    const addNote = async (letter: string) => {
      const [{ fileId }] = await db
        .insert(files)
        .values({
          name: "note.pdf",
          type: "application/pdf",
          size: 1000,
          fingerprint: letter.repeat(64),
          keyEncrypted: Buffer.from("made-up"),
          addedBy: userId,
        })
        .returning({ fileId: files.id })
      await db.insert(attachedFiles).values({ fileId, leaveRequestId: id })
      const store = {
        uploadAddress: () => Promise.resolve(""),
        openAddress: () => Promise.resolve(""),
        sizeOf: () => Promise.resolve(encryptedSize(1000)),
        read: () => Promise.reject(new Error("Not part of this test")),
        write: () => Promise.reject(new Error("Not part of this test")),
        remove: () => Promise.resolve(),
      }
      await finishAttachedFile(
        { ...(await as(champa)), files: { store, secret: "" } },
        { place: "leave", id },
        fileId
      )
    }
    await forget()
    await addNote("a")
    // It came along with the request.
    expect(await told()).toEqual([])
    await db
      .update(requests)
      .set({ createdAt: new Date(Date.now() - 3600 * 1000) })
      .where(eq(requests.id, id))
    // Also when the manager is in HR.
    await giveRole(db, manager, "hr")
    await addNote("b")
    await db
      .delete(userRoles)
      .where(
        and(
          eq(userRoles.role, "hr"),
          eq(userRoles.userId, (await actor(manager)).userId)
        )
      )
    expect(await told()).toEqual([
      "1 leave_file_added added a file to their leave",
    ])
  })
})

describe("records and logins", () => {
  it("tells HR about suggestions, and the person about the answer", async () => {
    const values = { spouseName: "Made-up Name" }
    const id = await suggestChange(
      db,
      await actor(champa),
      "personal",
      values,
      today
    )
    expect(await told()).toEqual([
      "1 change_suggested suggested a change to their record",
    ])
    const no = { approve: false, reason: "Made-up reason" } as const
    await decideProfileChange(db, await actor(hr), id, no, today)
    expect(await told({ isUnread: true })).toEqual([
      "3 change_answered refused your suggested change",
    ])
    const saved = JSON.stringify(await db.select().from(news))
    expect(saved).not.toMatch(/Made-up Name|Made-up reason/)
  })

  it("tells each side what the other changed, without the values", async () => {
    const contacts = [
      { name: "Secret Person", relationship: "Friend", phone: "01000 000777" },
    ]
    // Twice the same is told once, and other details stand beside it.
    await saveEmergencyContacts(await as(champa), contacts)
    await saveEmergencyContacts(await as(champa), contacts)
    await editPart(await as(champa), "personalContact", {
      secondMobile: "01000 000779",
    })
    await editPart(await as(hr, codeOf(champa)), "personalContact", {
      presentAddress: "Secret street",
    })
    // Work details, such as an email address, are no news.
    await editPart(await as(hr, codeOf(champa)), "work", {
      workPhone: "01000 000778",
    })
    expect(await told()).toEqual([
      "1 own_details_changed changed their contact details",
      "1 own_details_changed changed their emergency contacts",
      "3 details_changed changed your contact details",
    ])
    expect(JSON.stringify(await db.select().from(news))).not.toMatch(/Secret/)
  })

  it("tells about a new manager on its day, and not before", async () => {
    const employeeId = await employeeOf(champa)
    const [job] = await db
      .select()
      .from(jobHistory)
      .where(eq(jobHistory.employeeId, employeeId))
    const change = {
      departmentId: job.departmentId,
      designationId: job.designationId,
      locationId: job.locationId,
      employmentType: job.employmentType,
      managerId: await employeeOf(dipu),
    }
    const tomorrow = addDays(today, 1)
    const context = await as(hr, codeOf(champa))
    await changeJob(context, { ...change, effectiveFrom: tomorrow })
    await tellStartedJobs(db, today, today)
    expect(await told()).toEqual([])

    await tellStartedJobs(db, tomorrow, tomorrow)
    expect(await told()).toEqual([
      "3 job_started Your manager has changed",
      "4 job_started Champa Testwala reports to you now",
      "5 job_started Champa Testwala doesn't report to you anymore",
    ])
    await db
      .delete(jobHistory)
      .where(
        and(
          eq(jobHistory.employeeId, employeeId),
          eq(jobHistory.effectiveFrom, tomorrow)
        )
      )
  })

  it("tells the person and the other admins about roles and exports", async () => {
    const id = await employeeOf(dipu)
    await giveRole(db, hr, "admin")
    await changeUser(await as(admin), id, { roles: ["it"] })
    await exportEmployees(db, await actor(hr), today, { include: [] })
    const people = await told()
    await changeUser(await as(admin), id, { roles: [] })
    await db
      .delete(userRoles)
      .where(
        and(
          eq(userRoles.role, "admin"),
          eq(userRoles.userId, (await actor(hr)).userId)
        )
      )
    expect(people).toEqual([
      "1 roles_changed changed the roles of Dipu Placeholder",
      "4 roles_changed changed your roles",
      expect.stringMatching(/^6 employees_exported exported \d+ employees/),
    ])
  })

  it("tells admins once about many ID numbers in an hour", async () => {
    const { userId } = await actor(hr)
    const people = await db.select({ id: employees.id }).from(employees)
    const numbers = people
      .flatMap(({ id }) => ["nid", "tin", "passport"].map((one) => [id, one]))
      .slice(0, 9)
    await db.insert(activityLog).values(
      numbers.map(([employeeId, field]) => ({
        actorId: userId,
        action: "official_id.revealed",
        employeeId,
        details: { field },
      }))
    )
    const context = { ...(await as(hr)), idKey: undefined }
    await tellManyReveals(db, context)
    expect(await told()).toEqual([])
    await db.insert(activityLog).values({
      actorId: userId,
      action: "official_id.revealed",
      employeeId: people.at(-1)!.id,
      details: { field: "nid" },
    })
    await tellManyReveals(db, context)
    await tellManyReveals(db, context)
    expect(await told()).toEqual([
      "6 ids_shown showed 10 ID numbers within an hour",
    ])
  })
})

it("tells everyone about a notice, until it is removed", async () => {
  const id = await addNotice(await as(hr), {
    title: "Made-up title",
    body: "Made-up words",
    shownUntil: addDays(today, 3),
  })
  const everyone = await told()
  expect(everyone.some((one) => one.startsWith("1 "))).toBe(false)
  expect(everyone).toContain("3 notice_new New notice from HR")

  await call(champa, `/notices/${id}/read`, {})
  await changeNotice(await as(hr), id, { title: "Better title" })
  const list = await listFor(champa)
  expect(list).toMatchObject({ unread: 0, news: [{ detail: "Better title" }] })
  await changeNotice(await as(hr), id, { tellAgain: true })
  expect((await listFor(champa)).unread).toBe(1)

  await removeNotice(await as(hr), id)
  expect(await told()).toEqual([])
})

describe("office requests", () => {
  const ask = async (kind: "equipment" | "it_help") =>
    sendOfficeRequest(await as(champa), {
      kind,
      subject: "Made-up wish",
      details: null,
      equipmentId: null,
    })

  it("go from the manager to IT, and back to the person", async () => {
    const id = await ask("equipment")
    expect(await told()).toEqual(["5 office_sent asked for new equipment"])
    await decideOfficeRequest(await as(manager), id, { approve: true })
    expect(await told({ isUnread: true })).toEqual([
      "1 office_approved asked for new equipment, and their manager approved it",
    ])
    await startOfficeRequest(await as(hr), id)
    expect(await told({ isUnread: true })).toEqual([
      "3 office_progress started on your request for new equipment",
    ])
    await tellLateOfficeRequests(db, today)
    expect(await told({ isUnread: true })).toHaveLength(1)
  })

  it("move to IT once when the manager can't answer", async () => {
    const id = await ask("equipment")
    const login = eq(users.id, (await actor(manager)).userId)
    await db.update(users).set({ disabledAt: new Date() }).where(login)
    await tellLateOfficeRequests(db, today)
    await tellLateOfficeRequests(db, today)
    await db.update(users).set({ disabledAt: null }).where(login)
    expect((await told()).filter((one) => one.startsWith("1 "))).toEqual([
      "1 office_moved asked for new equipment, and their manager can't answer now",
    ])
    await withdrawOfficeRequest(await as(champa), id)
    expect(await told({ isUnread: true })).toEqual([])
  })
})

describe("tasks and projects", () => {
  const give = async (
    giver: number,
    person: number | "hr",
    values: Partial<NewTask> = {}
  ) =>
    addTask(await as(giver), {
      title: "Made-up task",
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

  it("tell whoever has the next step", async () => {
    const id = await give(manager, champa, {
      needsCheck: true,
      followers: [codeOf(dipu)],
    })
    expect(await told()).toEqual(["3 task_given gave you a task"])
    const move = async (person: number, status: string, message?: string) =>
      moveTask(await as(person), id, { status, message: message ?? null })
    await move(champa, "in_progress")
    expect(await told({ isUnread: true })).toEqual([])
    await move(champa, "to_check")
    expect(await told({ isUnread: true })).toEqual([
      "5 task_to_check asks you to check a task",
    ])
    await move(manager, "in_progress", "Made-up reason")
    expect(await told({ isUnread: true })).toEqual([
      "3 task_sent_back sent a task back to you",
    ])
    await move(champa, "to_check")
    await move(manager, "done")
    expect(await told({ isUnread: true })).toEqual([
      "3 task_news finished a task",
      "4 task_news finished a task",
    ])
  })

  it("name people in comments, and tell the others about them", async () => {
    const id = await give(manager, champa)
    await forget()
    await commentOnTask(await as(champa), id, {
      message: "Made-up words",
      mentions: [codeOf(babul)],
    })
    expect(await told()).toEqual([
      "2 task_named named you in a comment",
      "5 task_news commented on a task",
    ])
  })

  it("leave out whoever only follows and doesn't want to hear", async () => {
    const them = eq(users.id, (await actor(dipu)).userId)
    await db.update(users).set({ wantsFollowed: false }).where(them)
    const id = await give(manager, champa, { followers: [codeOf(dipu)] })
    await forget()
    await moveTask(await as(champa), id, { status: "done", message: null })
    await commentOnTask(await as(manager), id, {
      message: "Thanks",
      mentions: [codeOf(dipu)],
    })
    await db.update(users).set({ wantsFollowed: true }).where(them)
    // A name in a comment still reaches them.
    expect(await told()).toEqual([
      "3 task_news commented on a task",
      "4 task_named named you in a comment",
      "5 task_news finished a task",
    ])
  })

  it("never tell about a private one, or whoever did it themselves", async () => {
    await give(champa, champa, { isPrivate: true, priority: "urgent" })
    await give(champa, champa)
    expect(await told()).toEqual([])
  })

  it("tell all of HR until someone takes it", async () => {
    await giveRole(db, dipu, "hr")
    const id = await give(manager, "hr", { priority: "urgent" })
    expect(await told({ isUnread: true })).toEqual([
      "1 task_urgent gave HR an urgent task",
      "4 task_urgent gave HR an urgent task",
    ])
    await takeTask(await as(hr), id)
    expect(await told({ isUnread: true })).toEqual([])
    await db
      .delete(userRoles)
      .where(eq(userRoles.userId, (await actor(dipu)).userId))
  })

  it("tell new members once, and everyone when a project closes", async () => {
    const id = await addProject(await as(manager), {
      name: "Made-up project",
      description: null,
      members: [codeOf(champa)],
      isOpen: false,
      endsOn: null,
    })
    await changeProject(await as(manager), id, {
      members: [codeOf(champa), codeOf(dipu)],
    })
    expect(await told()).toEqual([
      "3 project_joined added you to a project",
      "4 project_joined added you to a project",
    ])
    await forget()
    await closeProject(await as(manager), id, true)
    expect(await told()).toEqual([
      "3 project_closed closed a project",
      "4 project_closed closed a project",
    ])
  })

  it("nothing to hand over is no news", async () => {
    await handOverWork(db, today)
    expect(await told()).toEqual([])
  })
})

it("settles only what asked for something", async () => {
  const who = eq(users.id, (await actor(champa)).userId)
  const about = { by: null, text: "Made-up", path: "/memos/1" }
  await tell(db, today, who, { ...about, kind: "memo_turn", status: "pending" })
  await tell(db, today, who, { ...about, kind: "memo_reply" })
  await settle(db, ["/memos/1"])
  const rows = await db.select().from(news).where(like(news.path, "/memos/%"))
  expect(
    rows.map(({ kind, status, readAt }) => [kind, status, !!readAt])
  ).toEqual(
    expect.arrayContaining([
      ["memo_turn", null, true],
      ["memo_reply", null, false],
    ])
  )
})
