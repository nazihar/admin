import { eq, isNull, sql } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import {
  addSampleData,
  giveRole,
  noAuth,
  sampleSignIn,
  testIdentify,
} from "../db/sample-data"
import {
  emails,
  equipment,
  equipmentTypes,
  leaveTypes,
  officeEvents,
  officeRequests,
  officeSettings,
  userRoles,
  users,
} from "../db/schema"
import { freshDatabase } from "../db/test-database"
import { addDays } from "../shared/leave-days"
import type { OfficeKind } from "../shared/office-requests"
import { officeToday } from "../shared/today"
import { findActor } from "./actor"
import { createApp } from "./app"
import { requestLeave } from "./leave-requests"
import { emailEndingWarranties } from "./office-emails"
import { emailLateOfficeRequests } from "./office-requests"
import { remindApprovers } from "./reminders"

const { db, close } = await freshDatabase()
afterAll(close)
await addSampleData(db)
await db.update(officeSettings).set({ leaveStartsOn: "2026-12-01" })
await db
  .update(users)
  .set({ email: sql`replace(${users.email}, 'example.com', 'office.test')` })

const app = createApp({
  connectAuth: noAuth,
  identify: testIdentify,
  openDatabase: () => Promise.resolve({ db, close: () => Promise.resolve() }),
})

const hr = 1
const it4 = 4
const manager = 5
/** Reports to number 5. */
const employee = 3
const name = "Champa Testwala"
const today = officeToday()
const address = (person: number) => `person${person}@office.test`

beforeEach(async () => {
  await db.delete(emails)
  await db.delete(officeEvents)
  await db.delete(officeRequests)
  await db.delete(userRoles).where(eq(userRoles.role, "it"))
  await giveRole(db, it4, "it")
})

async function send(person: number, path: string, body: unknown = {}) {
  const response = await app.request(
    `/api/office-requests${path}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Test-Sign-In": sampleSignIn(person),
      },
      body: JSON.stringify(body),
    },
    { APP_ENV: "test" }
  )
  expect(response.ok).toBe(true)
  return response
}

const ask = async (kind: OfficeKind, person = employee) => {
  const response = await send(person, "", {
    kind,
    subject: "A secret wish",
    details: "Secret details",
    equipmentId: null,
  })
  return ((await response.json()) as { id: string }).id
}
const write = (person: number, id: string) =>
  send(person, `/${id}/messages`, { message: "Secret words" })

/** The emails since the last look, without forgetting them. */
let seen = new Set<string>()
beforeEach(() => {
  seen = new Set()
})
async function news() {
  const rows = await db
    .select({
      id: emails.id,
      to: users.email,
      kind: emails.kind,
      subject: emails.subject,
      text: emails.text,
      path: emails.path,
    })
    .from(emails)
    .innerJoin(users, eq(users.id, emails.userId))
    .orderBy(users.email)
  const added = rows.filter(({ id }) => !seen.has(id))
  for (const { id } of added) seen.add(id)
  expect(JSON.stringify(added).toLowerCase()).not.toContain("secret")
  return added.map(({ to, kind, subject, text, path }) => ({
    to,
    kind,
    subject,
    text,
    path,
  }))
}

const switchLogin = async (person: number, isOn: boolean) =>
  db
    .update(users)
    .set({ disabledAt: isOn ? null : new Date() })
    .where(eq(users.email, address(person)))

describe("who gets an email", () => {
  it("the manager for new equipment, then IT, then the person", async () => {
    const id = await ask("equipment")
    expect(await news()).toMatchObject([
      {
        to: address(manager),
        kind: "request_sent",
        subject: `${name} is waiting for your answer`,
        path: `/approvals/office/${id}`,
      },
    ])
    await send(manager, `/${id}/decision`, { approve: true })
    const [toIt, ...others] = await news()
    expect(others).toEqual([])
    expect(toIt).toMatchObject({
      to: address(it4),
      path: `/office-requests/${id}`,
    })
    expect(toIt.text).toContain("their manager approved it")

    await send(it4, `/${id}/start`)
    expect(await news()).toEqual([])
    await send(it4, `/${id}/done`, { message: "Secret place" })
    expect(await news()).toMatchObject([
      {
        to: address(employee),
        kind: "request_answered",
        subject: "Your request for new equipment is done",
        path: `/requests/office/${id}`,
      },
    ])
    await send(employee, `/${id}/reopen`, { message: "Secret problem" })
    expect(await news()).toMatchObject([
      { to: address(it4), subject: `${name} says a request isn't solved` },
    ])
  })

  it("IT for anything else, and the person when it is refused", async () => {
    const id = await ask("repair")
    expect(await news()).toMatchObject([{ to: address(it4) }])
    await send(it4, `/${id}/decision`, { approve: false, reason: "Secret" })
    expect(await news()).toMatchObject([
      {
        to: address(employee),
        subject: "Your request for a repair was refused",
      },
    ])
  })

  it("HR while nobody has the IT role", async () => {
    await db.delete(userRoles).where(eq(userRoles.role, "it"))
    await ask("it_help")
    expect((await news()).map(({ to }) => to)).toEqual([address(hr)])
  })

  it("nobody about what they did themselves, or took back", async () => {
    const id = await ask("stationery", it4)
    await send(it4, `/${id}/done`, { message: null })
    const other = await ask("stationery")
    await news()
    await send(employee, `/${other}/withdraw`)
    expect(await news()).toEqual([])
  })
})

describe("messages", () => {
  it("in a row are one email, until the other side does something", async () => {
    const id = await ask("it_help")
    await news()
    // IT just got the request itself.
    await write(employee, id)
    expect(await news()).toEqual([])

    await write(it4, id)
    await write(it4, id)
    expect(await news()).toMatchObject([
      {
        to: address(employee),
        subject: "New message about your request for IT help",
      },
    ])
    await write(employee, id)
    await write(employee, id)
    expect(await news()).toMatchObject([
      { to: address(it4), subject: `${name} wrote about a request` },
    ])
    await write(it4, id)
    expect(await news()).toHaveLength(1)
  })

  it("send another email after a day", async () => {
    const id = await ask("it_help")
    await write(it4, id)
    await news()
    await db.update(emails).set({ createdAt: sql`now() - interval '25 hours'` })
    await write(it4, id)
    expect(await news()).toHaveLength(1)
  })

  it("go to the manager while it waits for them", async () => {
    const id = await ask("equipment")
    await write(manager, id)
    await news()
    await write(employee, id)
    expect((await news()).map(({ to }) => to)).toEqual([address(manager)])
  })
})

describe("a request that moves", () => {
  it("is emailed once to whoever has to answer it now", async () => {
    const id = await ask("equipment")
    await news()
    await emailLateOfficeRequests(db, today)
    expect(await news()).toEqual([])

    await switchLogin(manager, false)
    await emailLateOfficeRequests(db, today)
    await emailLateOfficeRequests(db, today)
    await switchLogin(manager, true)
    const moved = await news()
    expect(moved).toMatchObject([
      { to: address(it4), path: `/office-requests/${id}` },
    ])
    expect(moved[0].text).toContain("their manager can't answer now")
    await emailLateOfficeRequests(db, today)
    expect(await news()).toEqual([])
  })
})

describe("reminders", () => {
  /** Sunday 7 March, 10 AM at the office. */
  const markSent = () =>
    db
      .update(emails)
      .set({ sentAt: new Date("2027-03-07T04:00:00Z") })
      .where(isNull(emails.sentAt))

  it("come once, after two whole working days", async () => {
    const id = await ask("it_help")
    await markSent()
    await news()
    await remindApprovers(db, "2027-03-09")
    expect(await news()).toEqual([])
    await remindApprovers(db, "2027-03-10")
    expect(await news()).toMatchObject([
      {
        to: address(it4),
        kind: "reminder",
        subject: `Reminder: ${name} is waiting for your answer`,
        path: `/office-requests/${id}`,
      },
    ])
    await remindApprovers(db, "2027-03-11")
    expect(await news()).toEqual([])
  })

  it("don't come after someone started, unless the person wrote", async () => {
    const id = await ask("it_help")
    await send(it4, `/${id}/start`)
    await markSent()
    await news()
    await remindApprovers(db, "2027-03-10")
    expect(await news()).toEqual([])

    await write(employee, id)
    await markSent()
    await news()
    await remindApprovers(db, "2027-03-10")
    expect(await news()).toMatchObject([{ to: address(it4), kind: "reminder" }])
  })

  it("go to the manager, together with leave that waits", async () => {
    const id = await ask("equipment")
    await markSent()
    await news()
    await remindApprovers(db, "2027-03-10")
    expect(await news()).toMatchObject([
      { to: address(manager), path: `/approvals/office/${id}` },
    ])
    await db.delete(emails).where(eq(emails.kind, "reminder"))

    const [{ id: typeId }] = await db
      .select()
      .from(leaveTypes)
      .where(eq(leaveTypes.name, "Sick leave"))
    const actor = (await findActor(db, sampleSignIn(employee), "2027-03-07"))!
    await requestLeave(db, actor, "2027-03-07", {
      typeId,
      startsOn: "2027-03-15",
      endsOn: "2027-03-15",
      halfDay: null,
      note: "Made-up illness",
    })
    // Someone in IT too has to look at two lists.
    await giveRole(db, manager, "it")
    await ask("repair")
    await markSent()
    await news()
    await remindApprovers(db, "2027-03-10")
    const both = (await news()).find(({ to }) => to === address(manager))
    expect(both).toMatchObject({
      subject: "Reminder: 3 requests are waiting for your answer",
      path: "/",
    })
  })
})

describe("warranties", () => {
  const add = async (label: string, warrantyEndsOn: string) => {
    const [{ id: typeId }] = await db.select().from(equipmentTypes)
    const [{ id }] = await db
      .insert(equipment)
      .values({ name: label, typeId, warrantyEndsOn })
      .returning({ id: equipment.id })
    return id
  }

  it("are emailed to IT once, and again for a new end", async () => {
    await db.update(equipment).set({ warrantyEndsOn: null })
    const id = await add("Sample Printer", addDays(today, 30))
    await add("Sample Screen", addDays(today, 31))
    await emailEndingWarranties(db, today)
    await emailEndingWarranties(db, today)
    expect(await news()).toMatchObject([
      {
        to: address(it4),
        subject: "The warranty of Sample Printer ends soon",
        path: `/equipment/${id}`,
      },
    ])

    const later = addDays(today, 20)
    await db.update(equipment).set({ warrantyEndsOn: later })
    await emailEndingWarranties(db, today)
    const [many, ...others] = await news()
    expect(others).toEqual([])
    expect(many.subject).toMatch(/^\d+ warranties end soon$/)
    expect(many.path).toBe("/")
  })
})
