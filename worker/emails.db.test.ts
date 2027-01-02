import { eq, sql } from "drizzle-orm"
import type { AnyPgColumn } from "drizzle-orm/pg-core"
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
  news,
  officeSettings,
  requests,
  usageReadings,
  users,
} from "../db/schema"
import { freshDatabase } from "../db/test-database"
import { addDays } from "../shared/leave-days"
import { findActor } from "./actor"
import { editPart } from "./editing"
import { addEmployee, getNewEmployeeOptions } from "./employees"
import { contentOf, forgetOldEmails, sendWaitingEmails } from "./email-sender"
import {
  cancelLeave,
  decideLeave,
  enterLeave,
  requestLeave,
} from "./leave-requests"
import { emailMornings } from "./morning-email"
import { getNotificationSettings } from "./notification-settings"
import { tellLateRequests } from "./request-lists"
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
  await db.delete(news)
})

const useRealAddresses = () =>
  db
    .update(users)
    .set({ email: sql`replace(${users.email}, 'example.com', 'office.test')` })

const waiting = () =>
  db
    .select({
      to: sql<string>`coalesce(${emails.toAddress}, ${users.email})`,
      kind: emails.kind,
      subject: emails.subject,
    })
    .from(emails)
    .innerJoin(users, eq(users.id, emails.userId))
    .orderBy(users.email)

const isRecent = (at: AnyPgColumn) =>
  sql`${at} between now() - interval '1 hour' and now()`
/** The morning email of that date: to whom, and its lines. */
const mornings = async (date = today, seenBy = {}) => {
  const now = new Date(`${date}T00:10:00Z`)
  // Saved with the real time, which is not the day of the test.
  const at = new Date(now.getTime() - 1000)
  await db.update(news).set({ at }).where(isRecent(news.at))
  await db
    .update(emails)
    .set({ createdAt: at })
    .where(isRecent(emails.createdAt))
  await emailMornings(db, date, { most: 90, ...seenBy }, now)
  const rows = await db
    .select({ id: emails.id, to: users.email, text: emails.text })
    .from(emails)
    .innerJoin(users, eq(users.id, emails.userId))
    .where(eq(emails.kind, "morning"))
    .orderBy(users.email)
  // So that the next look only has what is new.
  await db
    .update(emails)
    .set({ kind: "news" })
    .where(eq(emails.kind, "morning"))
  return rows.map(({ to, text }) => ({
    to,
    lines: text.split("\n").filter((line) => !line.startsWith("You can")),
  }))
}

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
        kind: "news",
        subject: "Champa Testwala is waiting for your answer",
      },
    ])

    await db.delete(emails)
    const refusal = { approve: false, reason: "Made-up reason" } as const
    await decideLeave(db, await actor(manager), id, refusal, today)
    expect(await waiting()).toEqual([
      {
        to: address(teamMember),
        kind: "news",
        subject: "Your leave request was refused",
      },
    ])
  })

  it("HR in the morning after the manager approves, or doesn't answer", async () => {
    const id = await askForLeave(teamMember)
    await tellLateRequests(db, today)
    expect((await waiting()).map(({ to }) => to)).toEqual([address(manager)])
    await db.delete(emails)
    await decideLeave(db, await actor(manager), id, approval, today)
    await tellLateRequests(db, today)
    expect(await waiting()).toEqual([])
    expect(await mornings()).toEqual([
      {
        to: address(hr),
        lines: [
          "Champa Testwala asked for leave, and their manager approved it.",
        ],
      },
    ])
    await db.delete(emails)
    await decideLeave(db, await actor(hr), id, approval, today)
    expect(await waiting()).toMatchObject([
      { to: address(teamMember), subject: "Your leave request was approved" },
    ])

    const late = await askForLeave(teamMember)
    await sentOn(late, "2027-03-01")
    await db.delete(emails)
    await tellLateRequests(db, today)
    await tellLateRequests(db, today)
    expect(await waiting()).toEqual([])
    expect(await mornings()).toEqual([
      {
        to: address(hr),
        lines: [
          "Champa Testwala asked for leave, and their manager hasn't answered.",
        ],
      },
    ])
  })

  it("HR at once if the leave starts today or tomorrow", async () => {
    const [{ id: typeId }] = await db
      .select()
      .from(leaveTypes)
      .where(eq(leaveTypes.name, "Casual leave"))
    const id = await requestLeave(db, await actor(teamMember), today, {
      typeId,
      startsOn: "2027-03-08",
      endsOn: "2027-03-08",
      halfDay: null,
      note: null,
    })
    await db.delete(emails)
    await decideLeave(db, await actor(manager), id, approval, today)
    expect(await waiting()).toMatchObject([{ to: address(hr), kind: "news" }])
    expect(await mornings()).toEqual([])
    await decideLeave(db, await actor(hr), id, approval, today)
    await cancelLeave(db, await actor(teamMember), id, today)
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

    await tellLateRequests(db, today)
    await tellLateRequests(db, today)
    const told = await db
      .select({ to: users.email, path: news.path })
      .from(news)
      .innerJoin(users, eq(users.id, news.userId))
      .where(eq(news.kind, "request_unanswered"))
    expect(new Set(told.map(({ to }) => to))).toEqual(new Set([address(admin)]))
    expect(new Set(told.map(({ path }) => path)).size).toBe(told.length)
    await db.delete(news)

    const id = await askForLeave(teamMember)
    await decideLeave(db, await actor(manager), id, approval, today)
    await db.delete(emails)
    expect((await mornings("2027-03-08")).map(({ to }) => to)).toEqual([
      address(admin),
    ])
    await db.delete(emails)
    // Changes to a record can be private, so they wait for HR.
    await db.delete(news)
    await suggest(4)
    expect((await mornings("2027-03-08")).map(({ to }) => to)).toEqual([
      address(hr),
    ])

    await db
      .update(requests)
      .set({ status: "cancelled" })
      .where(eq(requests.id, hrLeave))
  })

  it("HR for a changed record, and an admin when HR asks", async () => {
    const id = await suggest(teamMember)
    expect(await waiting()).toEqual([])
    expect((await mornings()).map(({ to }) => to)).toEqual([address(hr)])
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
    expect((await mornings()).map(({ to }) => to)).toEqual([address(admin)])
  })

  it("someone with a new login, again if the address is corrected", async () => {
    const { userId, employeeId } = await actor(colleague)
    await db.delete(users).where(eq(users.id, userId))
    const context = { db, actor: await actor(admin), today }
    await giveLogin(context, employeeId!)
    // The made-up address isn't written to.
    expect(await waiting()).toEqual([])

    await editPart(
      { db, actor: await actor(hr), today, code: "NG-0002" },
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
    // Whoever reads the old address hears about it, without the new one.
    const [toOld, ...others] = await waiting()
    expect(others).toEqual([])
    expect(toOld).toMatchObject({ kind: "news" })
    expect(toOld.to).not.toBe(address(904))
    await db.delete(emails)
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

  it("only the person what HR entered, not their manager", async () => {
    await db.delete(emails)
    const [{ id: typeId }] = await db
      .select({ id: leaveTypes.id })
      .from(leaveTypes)
      .where(eq(leaveTypes.name, "Casual leave"))
    await enterLeave(
      { db, actor: await actor(hr), code: "NG-0003", today },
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
        kind: "news",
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
  const markAsked = (at = "2027-03-07T04:00:00Z") =>
    db
      .update(news)
      .set({ at: new Date(at), readAt: new Date(at) })
      .where(isRecent(news.at))
  const line =
    "Champa Testwala asked for leave, and has waited for you for more than 2 working days."

  it("come once, after two whole working days, also without the morning email", async () => {
    await askForLeave(teamMember)
    await markAsked()
    const login = eq(users.id, await userOf(manager))
    await db.update(users).set({ wantsTaskSummary: false }).where(login)
    expect(await mornings("2027-03-09")).toEqual([])
    expect(await mornings("2027-03-10")).toEqual([
      { to: address(manager), lines: [line] },
    ])
    expect(await mornings("2027-03-11")).toEqual([])
    await db.update(users).set({ wantsTaskSummary: true }).where(login)
  })

  it("follow the number of days that admins chose", async () => {
    await askForLeave(teamMember)
    await markAsked()
    await db.update(officeSettings).set({ reminderDays: 1 })
    const [email] = await mornings("2027-03-09")
    expect(email.lines[0]).toMatch(/more than 1 working day\.$/)
    await db.update(officeSettings).set({ reminderDays: 2 })
  })

  it("don't count the weekend or holidays, or come on them", async () => {
    await askForLeave(teamMember)
    // Tuesday, so two working days have passed on Friday.
    await markAsked("2027-03-09T04:00:00Z")
    expect(await mornings("2027-03-12")).toEqual([])
    await db
      .insert(holidays)
      .values({ date: "2027-03-14", name: "Made-up holiday" })
    expect(await mornings("2027-03-14")).toEqual([])
    expect(await mornings("2027-03-15")).toHaveLength(1)
    await db.delete(holidays).where(eq(holidays.date, "2027-03-14"))
  })

  it("are one line for everything that is late", async () => {
    await askForLeave(teamMember)
    await askForLeave(teamMember)
    await markAsked()
    await askForLeave(teamMember)
    await markAsked("2027-03-08T04:00:00Z")
    const many = (count: number) => [
      {
        to: address(manager),
        lines: [
          `${count} requests have waited for you for more than 2 working days.`,
        ],
      },
    ]
    expect(await mornings("2027-03-10")).toEqual(many(2))
    // Only because of the third, which wasn't late before.
    expect(await mornings("2027-03-11")).toEqual(many(3))
    expect(await mornings("2027-03-14")).toEqual([])
  })

  it("go to whoever has to answer now", async () => {
    const id = await askForLeave(teamMember)
    await markAsked()
    await decideLeave(db, await actor(manager), id, approval, today)
    await markAsked("2027-03-08T04:00:00Z")
    expect(await mornings("2027-03-10")).toEqual([])
    expect((await mornings("2027-03-11")).map(({ to }) => to)).toEqual([
      address(hr),
    ])
    await decideLeave(db, await actor(hr), id, approval, today)
    await db.delete(emails)
    await db.update(news).set({ remindedAt: null })
    expect(await mornings("2027-03-14")).toEqual([])
  })

  it("wait while the manager can answer again, for HR", async () => {
    const login = eq(users.id, await userOf(manager))
    await db.update(users).set({ disabledAt: new Date() }).where(login)
    await askForLeave(teamMember)
    await suggest(teamMember)
    await markAsked()
    await db.update(users).set({ disabledAt: null }).where(login)
    // HR hears only about the other one.
    expect(await mornings("2027-03-10")).toMatchObject(
      [{ to: address(hr), lines: [/suggested a change/] }].map(({ to }) => ({
        to,
      }))
    )

    await db.update(users).set({ disabledAt: new Date() }).where(login)
    const [reminder] = await mornings("2027-03-11")
    await db.update(users).set({ disabledAt: null }).where(login)
    expect(reminder).toMatchObject({
      to: address(hr),
      lines: ["2 requests have waited for you for more than 2 working days."],
    })
  })

  it("wait while someone is on leave", async () => {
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
    await db.delete(news)
    await suggest(teamMember)
    await markAsked()
    expect(await mornings("2027-03-10")).toEqual([])
    expect((await mornings("2027-03-11")).map(({ to }) => to)).toEqual([
      address(hr),
    ])
  })
})

describe("warnings for admins", () => {
  it("come once for each level, and once for a missed backup", async () => {
    const now = new Date()
    const warn = async (used: number) => {
      await db.delete(usageReadings)
      await db
        .insert(usageReadings)
        .values({ name: "neon_hours", used, readAt: now })
      await emailMornings(db, today, { most: 90 }, now)
      const rows = await db
        .select({ to: users.email, text: emails.text })
        .from(emails)
        .innerJoin(users, eq(users.id, emails.userId))
        .orderBy(emails.createdAt)
      expect(rows.every(({ to }) => to === address(admin))).toBe(true)
      return rows.map(({ text }) => text)
    }
    expect(await warn(60)).toEqual([])
    const near = expect.stringMatching(/^Database running time is at 72% of/)
    expect(await warn(72)).toEqual([near])
    expect(await warn(75)).toEqual([near])
    expect(await warn(90)).toHaveLength(2)

    const at = new Date(now.getTime() - 31 * 60 * 60 * 1000)
    await db.insert(backups).values({ name: "daily-made-up", size: 1, at })
    expect(await warn(90)).toHaveLength(3)
    const all = await warn(90)
    expect(all).toHaveLength(3)
    expect(all[2]).toContain("A nightly backup is missing")
  })
})

describe("sending", () => {
  const settings = {
    key: "made-up",
    from: "Nazihar Group <admin@office.test>",
    site: "https://office.test/",
    most: 90,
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
        kind: "news" as const,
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

  it("keeps the last emails of a day for whoever has to act", async () => {
    await add(40, { kind: "invitation", sentAt: now, mustAct: true })
    await add(2, { kind: "invitation", mustAct: true })
    await add(1)
    await send()
    expect(answers).toHaveBeenCalledTimes(1)

    await add(29, { kind: "sign_in_code", sentAt: now })
    await add(5)
    await add(1, { subject: "Your turn", mustAct: true })
    await send()
    expect(answers).toHaveBeenCalledTimes(2)
    expect(answers.mock.lastCall![0].subject).toBe("Your turn")

    await add(19, { kind: "sign_in_code", sentAt: now })
    await add(1, { mustAct: true })
    await send()
    expect(answers).toHaveBeenCalledTimes(2)

    const tomorrow = new Date("2027-03-08T00:10:00Z")
    await sendWaitingEmails(db, settings, tomorrow)
    expect(answers).toHaveBeenCalledTimes(10)
  })

  it("sends the morning email only on the same day", async () => {
    await add(1, { kind: "morning", subject: "Today" })
    await add(1, {
      kind: "morning",
      createdAt: new Date(now.getTime() - 20 * 60 * 60 * 1000),
    })
    await send()
    expect(answers.mock.calls.map(([{ subject }]) => subject)).toEqual([
      "Today",
    ])
  })

  it("tells admins whose address doesn't accept emails", async () => {
    await add(1)
    answers.mockReturnValueOnce(422)
    await send()
    expect(await db.select().from(news)).toMatchObject([
      {
        userId: await userOf(admin),
        kind: "address_refused",
        text: "Emails to Ayesha Sample don't arrive",
      },
    ])
    const settingsNow = await getNotificationSettings(
      { db, actor: await actor(admin) },
      90
    )
    expect(settingsNow.refused).toEqual([
      { name: "Ayesha Sample", code: "NG-0001" },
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
