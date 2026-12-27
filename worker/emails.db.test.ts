import { eq, isNull, sql } from "drizzle-orm"
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest"

import { addSampleData, sampleSignIn } from "../db/sample-data"
import {
  backups,
  emails,
  holidays,
  leaveTypes,
  officeSettings,
  requests,
  usageReadings,
  users,
} from "../db/schema"
import { freshDatabase } from "../db/test-database"
import { addDays } from "../shared/leave-days"
import { findActor } from "./actor"
import { editPart } from "./editing"
import { emailWarnings } from "./emails"
import { addEmployee, getNewEmployeeOptions } from "./employees"
import { contentOf, forgetOldEmails, sendWaitingEmails } from "./email-sender"
import {
  cancelLeave,
  decideLeave,
  enterLeave,
  requestLeave,
} from "./leave-requests"
import { remindApprovers } from "./reminders"
import { emailLateRequests } from "./request-lists"
import { decideProfileChange, suggestChange } from "./requests"
import { changeLoginEmail, changeUser, giveLogin } from "./users"

const { db, close } = await freshDatabase()
afterAll(close)

const hr = 1
const colleague = 2
const teamMember = 3
const manager = 5
const admin = 6
const today = "2027-03-07"
const address = (person: number) => `person${person}@office.test`

const actor = async (person: number) =>
  (await findActor(db, sampleSignIn(person), today))!
const userOf = async (person: number) => (await actor(person)).userId

beforeAll(async () => {
  await addSampleData(db)
  await db.update(officeSettings).set({ leaveStartsOn: "2026-12-01" })
  await useRealAddresses()
})
beforeEach(async () => {
  await db.delete(emails)
})

const useRealAddresses = () =>
  db
    .update(users)
    .set({ email: sql`replace(${users.email}, 'example.com', 'office.test')` })

const waiting = () =>
  db
    .select({ to: users.email, kind: emails.kind, subject: emails.subject })
    .from(emails)
    .innerJoin(users, eq(users.id, emails.userId))
    .orderBy(users.email)

let names = 0
const suggest = async (person: number) =>
  suggestChange(
    db,
    await actor(person),
    "personal",
    { spouseName: `Sample ${++names}` },
    today
  )
// A Saturday, so the next five days are working days, and so on.
let day = 13
/** Requests are saved with the real time, which is not the day of the test. */
const sentOn = (id: string, date: string) =>
  db
    .update(requests)
    .set({ createdAt: new Date(`${date}T04:00:00Z`) })
    .where(eq(requests.id, id))
const askForLeave = async (person: number) => {
  const [{ id: typeId }] = await db
    .select()
    .from(leaveTypes)
    .where(eq(leaveTypes.name, "Sick leave"))
  day += day % 7 === 4 ? 3 : 1
  const date = addDays("2027-03-01", day - 1)
  const id = await requestLeave(db, await actor(person), today, {
    typeId,
    startsOn: date,
    endsOn: date,
    halfDay: null,
    note: "Made-up illness",
  })
  await sentOn(id, today)
  return id
}

const approval = { approve: true } as const

describe("who gets an email", () => {
  it("the manager for leave, and then the person who asked", async () => {
    const id = await askForLeave(teamMember)
    expect(await waiting()).toEqual([
      {
        to: address(manager),
        kind: "request_sent",
        subject: "Champa Testwala is waiting for your answer",
      },
    ])

    await db.delete(emails)
    const refusal = { approve: false, reason: "Made-up reason" } as const
    await decideLeave(db, await actor(manager), id, refusal, today)
    expect(await waiting()).toEqual([
      {
        to: address(teamMember),
        kind: "request_answered",
        subject: "Your leave request was refused",
      },
    ])
  })

  it("HR after the manager approves, or doesn't answer in time", async () => {
    const id = await askForLeave(teamMember)
    await emailLateRequests(db, today)
    expect((await waiting()).map(({ to }) => to)).toEqual([address(manager)])
    await db.delete(emails)
    await decideLeave(db, await actor(manager), id, { approve: true }, today)
    expect((await waiting()).map(({ to }) => to)).toEqual([address(hr)])
    await emailLateRequests(db, today)
    expect(await waiting()).toHaveLength(1)
    await db.delete(emails)
    await decideLeave(db, await actor(hr), id, { approve: true }, today)
    expect(await waiting()).toMatchObject([
      { to: address(teamMember), subject: "Your leave request was approved" },
    ])

    const late = await askForLeave(teamMember)
    await sentOn(late, "2027-03-01")
    await db.delete(emails)
    // Someone who was the manager then got an email, which HR doesn't see.
    await db.insert(emails).values({
      userId: await userOf(4),
      kind: "request_sent",
      subject: "Sample",
      text: "Sample",
      button: "Open",
      path: `/requests/${late}`,
    })
    await emailLateRequests(db, today)
    await emailLateRequests(db, today)
    expect((await waiting()).map(({ to }) => to)).toEqual([
      address(hr),
      address(4),
    ])
  })

  it("HR for leave when the manager can't sign in", async () => {
    const login = eq(users.id, await userOf(manager))
    await db.update(users).set({ disabledAt: new Date() }).where(login)
    await askForLeave(teamMember)
    await db.update(users).set({ disabledAt: null }).where(login)
    expect((await waiting()).map(({ to }) => to)).toEqual([address(hr)])
  })

  it("an admin while HR is away, once for each request", async () => {
    const before = await askForLeave(teamMember)
    await decideLeave(db, await actor(manager), before, approval, today)
    const [{ id: typeId }] = await db
      .select()
      .from(leaveTypes)
      .where(eq(leaveTypes.name, "Casual leave"))
    const hrLeave = await requestLeave(db, await actor(hr), today, {
      typeId,
      startsOn: today,
      endsOn: today,
      halfDay: null,
      note: null,
    })
    await decideLeave(db, await actor(admin), hrLeave, approval, today)
    await db.delete(emails)

    await emailLateRequests(db, today)
    const first = await waiting()
    expect(new Set(first.map(({ to }) => to))).toEqual(
      new Set([address(admin)])
    )
    await emailLateRequests(db, today)
    expect(await waiting()).toEqual(first)
    await db.delete(emails)

    const id = await askForLeave(teamMember)
    await db.delete(emails)
    await decideLeave(db, await actor(manager), id, approval, today)
    expect((await waiting()).map(({ to }) => to)).toEqual([address(admin)])
    await db.delete(emails)
    // Changes to a record can be private, so they wait for HR.
    await suggest(4)
    expect((await waiting()).map(({ to }) => to)).toEqual([address(hr)])

    await db
      .update(requests)
      .set({ status: "cancelled" })
      .where(eq(requests.id, hrLeave))
  })

  it("HR for a changed record, and an admin when HR asks", async () => {
    const id = await suggest(teamMember)
    expect((await waiting()).map(({ to }) => to)).toEqual([address(hr)])
    await db.delete(emails)

    const approve = { approve: true } as const
    await decideProfileChange(db, await actor(hr), id, approve, today)
    expect(await waiting()).toMatchObject([
      {
        to: address(teamMember),
        subject: "Your suggested change was approved",
      },
    ])
    await db.delete(emails)

    await suggest(hr)
    expect((await waiting()).map(({ to }) => to)).toEqual([address(admin)])
  })

  it("someone with a new login, again if the address is corrected", async () => {
    const { userId, employeeId } = await actor(colleague)
    await db.delete(users).where(eq(users.id, userId))
    const context = { db, actor: await actor(admin), today }
    await giveLogin(context, employeeId!)
    // The made-up address isn't written to.
    expect(await waiting()).toEqual([])

    await editPart(
      { db, actor: await actor(hr), today, code: "NZ-0002" },
      "work",
      {
        companyEmail: address(colleague),
      }
    )
    expect(await waiting()).toMatchObject([
      { to: address(colleague), kind: "invitation" },
    ])
  })

  it("someone HR adds with a login", async () => {
    const { departments, designations } = await getNewEmployeeOptions(
      db,
      await actor(hr)
    )
    const add = async (number: number, giveLogin: boolean) =>
      addEmployee(db, await actor(hr), today, {
        number,
        fullName: "Made-up Newcomer",
        companyEmail: address(number),
        primaryMobile: "01000 000900",
        joiningDate: today,
        departmentId: departments[0].id,
        designationId: designations[0].id,
        employmentType: "permanent",
        status: "probation",
        giveLogin,
      })
    await add(900, false)
    expect(await waiting()).toEqual([])
    await add(901, true)
    expect(await waiting()).toMatchObject([
      { to: address(901), kind: "invitation" },
    ])
  })

  it("someone whose login moved, also when it was switched off", async () => {
    await db.delete(emails)
    const context = { db, actor: await actor(admin), today }
    const { employeeId } = await actor(4)
    await changeUser(context, employeeId!, { disabled: true })
    await changeLoginEmail(context, employeeId!, { email: address(904) })
    expect(await waiting()).toEqual([])
    await changeUser(context, employeeId!, { disabled: false })
    expect(await waiting()).toMatchObject([
      { to: address(904), kind: "invitation" },
    ])

    await db.delete(emails)
    await changeLoginEmail(context, employeeId!, { email: address(905) })
    expect(await waiting()).toMatchObject([
      { to: address(905), kind: "invitation" },
    ])
  })

  it("tells the person and their manager what HR entered", async () => {
    await db.delete(emails)
    const [{ id: typeId }] = await db
      .select({ id: leaveTypes.id })
      .from(leaveTypes)
      .where(eq(leaveTypes.name, "Casual leave"))
    await enterLeave(
      { db, actor: await actor(hr), code: "NZ-0003", today },
      {
        typeId,
        startsOn: "2027-02-01",
        endsOn: "2027-02-01",
        halfDay: null,
        note: "Private",
      }
    )
    const saved = await waiting()
    expect(saved.map(({ subject }) => subject).sort()).toEqual([
      "Leave was entered for Champa Testwala",
      "Leave was entered for you",
    ])
  })

  it("the manager when someone cancels their leave", async () => {
    const id = await askForLeave(teamMember)
    for (const person of [manager, hr]) {
      await decideLeave(db, await actor(person), id, { approve: true }, today)
    }
    await db.delete(emails)
    await cancelLeave(db, await actor(teamMember), id, today)
    expect(await waiting()).toEqual([
      {
        to: address(manager),
        kind: "request_answered",
        subject: "Approved leave was cancelled for Champa Testwala",
      },
    ])
  })

  it("never says what kind of leave it is, or why", async () => {
    const id = await askForLeave(teamMember)
    const refusal = { approve: false, reason: "Made-up reason" } as const
    await decideLeave(db, await actor(manager), id, refusal, today)
    const saved = JSON.stringify(await db.select().from(emails))
    expect(saved).not.toMatch(/sick|illness|made-up reason/i)
  })
})

describe("reminders", () => {
  beforeEach(async () => {
    await db
      .update(requests)
      .set({ status: "withdrawn" })
      .where(eq(requests.status, "pending"))
  })

  /** Sunday 7 March, 10 AM at the office, unless the test says otherwise. */
  const markSent = (at = "2027-03-07T04:00:00Z") =>
    db
      .update(emails)
      .set({ sentAt: new Date(at) })
      .where(isNull(emails.sentAt))
  /** The daily run of that date. */
  const remind = async (date: string) => {
    const before = new Set(
      (await db.select({ id: emails.id }).from(emails)).map(({ id }) => id)
    )
    await remindApprovers(db, date)
    const added = (
      await db
        .select({
          id: emails.id,
          to: users.email,
          kind: emails.kind,
          subject: emails.subject,
          path: emails.path,
        })
        .from(emails)
        .innerJoin(users, eq(users.id, emails.userId))
    ).filter(({ id }) => !before.has(id))
    for (const { id } of added) {
      await db
        .update(emails)
        .set({ createdAt: new Date(`${date}T00:10:00Z`) })
        .where(eq(emails.id, id))
    }
    return added.map(({ to, kind, subject, path }) => ({
      to,
      kind,
      subject,
      path,
    }))
  }

  it("come once, after two whole working days", async () => {
    const id = await askForLeave(teamMember)
    // Not sent yet, so there is nothing to be reminded of.
    expect(await remind("2027-03-10")).toEqual([])
    await markSent()
    expect(await remind("2027-03-09")).toEqual([])
    expect(await remind("2027-03-10")).toEqual([
      {
        to: address(manager),
        kind: "reminder",
        subject: "Reminder: Champa Testwala is waiting for your answer",
        path: `/approvals/${id}`,
      },
    ])
    expect(await remind("2027-03-11")).toEqual([])
    expect(await remind("2027-03-14")).toEqual([])
  })

  it("don't count the weekend or holidays, or come on them", async () => {
    await askForLeave(teamMember)
    // Tuesday, so two working days have passed on Friday.
    await markSent("2027-03-09T04:00:00Z")
    expect(await remind("2027-03-12")).toEqual([])
    await db
      .insert(holidays)
      .values({ date: "2027-03-14", name: "Made-up holiday" })
    expect(await remind("2027-03-14")).toEqual([])
    expect(await remind("2027-03-15")).toHaveLength(1)
    await db.delete(holidays).where(eq(holidays.date, "2027-03-14"))
  })

  it("are one email for everything that is late", async () => {
    await askForLeave(teamMember)
    await askForLeave(teamMember)
    await markSent()
    await askForLeave(teamMember)
    await markSent("2027-03-08T04:00:00Z")
    const many = (count: number) => [
      {
        to: address(manager),
        kind: "reminder",
        subject: `Reminder: ${count} requests are waiting for your answer`,
        path: "/approvals",
      },
    ]
    expect(await remind("2027-03-10")).toEqual(many(2))
    // Only because of the third, which wasn't late before.
    expect(await remind("2027-03-11")).toEqual(many(3))
    expect(await remind("2027-03-14")).toEqual([])
  })

  it("go to whoever has to answer now", async () => {
    const id = await askForLeave(teamMember)
    await markSent()
    await decideLeave(db, await actor(manager), id, approval, today)
    await markSent("2027-03-08T04:00:00Z")
    expect(await remind("2027-03-10")).toEqual([])
    expect((await remind("2027-03-11")).map(({ to }) => to)).toEqual([
      address(hr),
    ])
    await decideLeave(db, await actor(hr), id, approval, today)
    await db.delete(emails).where(eq(emails.kind, "reminder"))
    expect(await remind("2027-03-14")).toEqual([])
  })

  it("still come for a request that was someone else's at the last one", async () => {
    const login = eq(users.id, await userOf(manager))
    await db.update(users).set({ disabledAt: new Date() }).where(login)
    const id = await askForLeave(teamMember)
    await suggest(teamMember)
    await markSent()
    await db.update(users).set({ disabledAt: null }).where(login)
    // The manager can answer again, so HR hears only about the other one.
    expect(await remind("2027-03-10")).toMatchObject([{ to: address(hr) }])

    await db.update(users).set({ disabledAt: new Date() }).where(login)
    const [reminder] = await remind("2027-03-11")
    await db.update(users).set({ disabledAt: null }).where(login)
    expect(reminder).toMatchObject({ to: address(hr), path: "/approvals" })
    const saved = await db
      .select({ requestIds: emails.requestIds })
      .from(emails)
      .where(eq(emails.path, "/approvals"))
    expect(saved[0].requestIds).toContain(id)
  })

  it("wait while someone is on leave", async () => {
    await suggest(teamMember)
    await markSent()
    const [{ id: typeId }] = await db
      .select()
      .from(leaveTypes)
      .where(eq(leaveTypes.name, "Casual leave"))
    const away = await requestLeave(db, await actor(hr), today, {
      typeId,
      startsOn: "2027-03-10",
      endsOn: "2027-03-10",
      halfDay: null,
      note: null,
    })
    await decideLeave(db, await actor(admin), away, approval, today)
    expect(await remind("2027-03-10")).toEqual([])
    expect((await remind("2027-03-11")).map(({ to }) => to)).toEqual([
      address(hr),
    ])
  })
})

describe("warnings for admins", () => {
  it("come once for each level, and once for a missed backup", async () => {
    const warn = async (used: number, readAt: Date) => {
      await db.delete(usageReadings)
      await db
        .insert(usageReadings)
        .values({ name: "neon_hours", used, readAt })
      await emailWarnings(db, today)
      return (await waiting()).map(({ to, subject }) => [to, subject])
    }
    const now = new Date()
    expect(await warn(60, now)).toEqual([])

    const near = [
      address(admin),
      "Database running time: over 70% of the free limit",
    ]
    expect(await warn(72, now)).toEqual([near])
    expect(await warn(75, now)).toEqual([near])
    expect(await warn(90, now)).toHaveLength(2)

    const at = new Date(now.getTime() - 31 * 60 * 60 * 1000)
    await db.insert(backups).values({ name: "daily-made-up", size: 1, at })
    expect(await warn(90, now)).toHaveLength(3)
    expect(await warn(90, now)).toContainEqual([
      address(admin),
      "A nightly backup is missing",
    ])
  })
})

describe("sending", () => {
  const settings = {
    key: "made-up",
    from: "Nazihar Group <admin@office.test>",
    site: "https://office.test/",
  }
  const answers = vi.fn<(body: { to: string; subject: string }) => number>()
  beforeEach(() => {
    answers.mockReset().mockReturnValue(200)
    vi.stubGlobal("fetch", (_url: string, { body }: { body: string }) => {
      const status = answers(
        JSON.parse(body) as { to: string; subject: string }
      )
      return Promise.resolve(new Response("{}", { status }))
    })
    vi.spyOn(console, "error").mockImplementation(() => undefined)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const now = new Date("2027-03-07T05:00:00Z")
  const add = async (
    many: number,
    values: Partial<typeof emails.$inferInsert> = {}
  ) => {
    const userId = await userOf(hr)
    await db.insert(emails).values(
      Array.from({ length: many }, (_, index) => ({
        userId,
        kind: "request_sent" as const,
        subject: `Email ${index}`,
        text: "Text",
        button: "Open",
        path: "/",
        createdAt: new Date(now.getTime() - 60_000 + index),
        ...values,
      }))
    )
  }
  const send = () => sendWaitingEmails(db, settings, now)

  it("sends each email once", async () => {
    await add(3)
    await Promise.all([send(), send()])
    await send()
    expect(answers).toHaveBeenCalledTimes(3)
    expect(answers.mock.calls[0][0].to).toBe(address(hr))
  })

  it("keeps what can't be sent now, and gives up on a refused one", async () => {
    await add(3)
    answers.mockReturnValueOnce(422).mockReturnValueOnce(429)
    await send()
    expect(answers).toHaveBeenCalledTimes(2)
    await send()
    expect(answers).toHaveBeenCalledTimes(4)
    expect(await db.$count(emails, eq(emails.sentAt, now))).toBe(2)
  })

  it("stays inside the free limit, and leaves room for requests", async () => {
    await add(40, { kind: "invitation", sentAt: now })
    await add(2, { kind: "invitation" })
    await add(1)
    await send()
    expect(answers).toHaveBeenCalledTimes(1)

    await add(49, { kind: "sign_in_code", sentAt: now })
    await add(5)
    await send()
    expect(answers).toHaveBeenCalledTimes(1)

    const tomorrow = new Date("2027-03-08T00:10:00Z")
    await sendWaitingEmails(db, settings, tomorrow)
    expect(answers).toHaveBeenCalledTimes(8)
  })

  it("sends emails about tasks last, and only on the same day", async () => {
    await add(1, { kind: "task", subject: "Task" })
    await add(1, { subject: "Leave", createdAt: now })
    await add(1, {
      kind: "task",
      createdAt: new Date(now.getTime() - 25 * 60 * 60 * 1000),
    })
    await send()
    expect(answers.mock.calls.map(([{ subject }]) => subject)).toEqual([
      "Leave",
      "Task",
    ])
  })

  it("sends a whole day's invitations in the morning run", async () => {
    await add(60, { kind: "invitation" })
    await send()
    expect(answers).toHaveBeenCalledTimes(40)
  })

  it("leaves out old news, and forgets it after a month", async () => {
    await add(1, { createdAt: new Date("2027-02-20T05:00:00Z") })
    await add(1, { createdAt: new Date("2027-02-01T05:00:00Z") })
    await send()
    expect(answers).not.toHaveBeenCalled()
    await forgetOldEmails(db, now)
    expect(await db.$count(emails)).toBe(1)
  })

  it("can't be changed by what someone calls themselves", () => {
    const { html, text } = contentOf(
      {
        subject: "",
        text: '<a href="x">',
        button: "Open",
        path: "/requests/1",
      },
      settings.site
    )
    expect(html).toContain("&lt;a href=&quot;x&quot;&gt;")
    expect(html).toContain('href="https://office.test/requests/1"')
    expect(text).toContain("Open: https://office.test/requests/1")
  })
})
