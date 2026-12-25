import { and, eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it } from "vitest"

import { addSampleData, sampleSignIn } from "../db/sample-data"
import {
  employees,
  holidays,
  jobHistory,
  leaveTypes,
  officeSettings,
  requests,
  userRoles,
  users,
} from "../db/schema"
import { freshDatabase } from "../db/test-database"
import { addDays } from "../shared/leave-days"
import type { LeaveDetails, RequestLists } from "../shared/requests"
import { findActor } from "./actor"
import { getLeaveMonth } from "./leave-calendar"
import { correctBalance, getEmployeeLeave } from "./leave"
import {
  cancelLeave,
  shortenLeave,
  decideLeave,
  enterLeave,
  getLeaveDetails,
  requestLeave,
} from "./leave-requests"
import { addHoliday, removeHoliday } from "./leave-settings"
import { Refusal } from "./refusal"
import { getRequest, listRequests } from "./request-lists"
import { withdrawRequest } from "./requests"

const { db, close } = await freshDatabase()
afterAll(close)

// People in the sample data. The manager leads the team member and the admin.
const hr = 1
const colleague = 2
const teamMember = 3
const manager = 5
const admin = 6
// A Sunday, and a working day.
const today = "2027-03-07"
const approve = { approve: true } as const

const actor = async (person: number, on = today) =>
  (await findActor(db, sampleSignIn(person), on))!
const typeId = async (name: string) =>
  (await db.select().from(leaveTypes).where(eq(leaveTypes.name, name)))[0].id
const ask = async (
  person: number,
  startsOn: string,
  endsOn = startsOn,
  { type = "Casual leave", halfDay = null as string | null, on = today } = {}
) => {
  const id = await requestLeave(db, await actor(person, on), on, {
    typeId: await typeId(type),
    startsOn,
    endsOn,
    halfDay,
    note: null,
  })
  // It is saved with the real time, which is not the day of the test.
  await db
    .update(requests)
    .set({ createdAt: new Date(`${on}T04:00:00Z`) })
    .where(eq(requests.id, id))
  return id
}
const decide = async (person: number, id: string, on = today) =>
  decideLeave(db, await actor(person, on), id, approve, on)
/** Both answers that the manager's team needs. */
const approveFully = async (id: string) => {
  await decide(manager, id)
  await decide(hr, id)
}
const cancel = async (person: number, id: string, on = today) =>
  cancelLeave(db, await actor(person, on), id, on)
const codeOf = (work: Promise<unknown>) =>
  work.then(
    () => "accepted",
    (error: unknown) => {
      if (error instanceof Refusal) return error.code
      throw error
    }
  )
const casual = async (person: number, on = today) => {
  const code = `NZ-000${person}`
  const { balances } = await getEmployeeLeave({
    db,
    actor: await actor(person, on),
    code,
    today: on,
  })
  const { left, waiting } = balances[0]
  return { left, waiting }
}
const lists = async (person: number, on = today) =>
  listRequests(db, await actor(person, on), on)
const ids = (list: RequestLists["mine"]) => list.map(({ id }) => id)

beforeAll(async () => {
  await addSampleData(db)
  await db.update(officeSettings).set({ leaveStartsOn: "2026-12-01" })
  await db.insert(holidays).values({ date: "2027-03-17", name: "Sample day" })
})

it("counts only working days, and takes them off when approved", async () => {
  // Tuesday to the next Sunday, with a holiday and a weekend inside.
  const id = await ask(teamMember, "2027-03-16", "2027-03-21")
  expect(await casual(teamMember)).toEqual({ left: 10, waiting: 3 })

  await decide(manager, id)
  expect(await casual(teamMember)).toEqual({ left: 10, waiting: 3 })
  await decide(hr, id)
  expect(await casual(teamMember)).toEqual({ left: 7, waiting: 0 })
  expect(await codeOf(decide(manager, id))).toBe("already_decided")
})

it("goes to the manager first, while HR looks on", async () => {
  const id = await ask(teamMember, "2027-04-04")
  expect(ids((await lists(manager)).toDecide)).toEqual([id])
  expect(ids((await lists(hr)).toDecide)).toEqual([])
  expect(ids((await lists(hr)).waitingForOthers)).toEqual([id])
  expect(await codeOf(decide(hr, id))).toBe("not_allowed")
  for (const person of [colleague, admin]) {
    const { toDecide, waitingForOthers, decided } = await lists(person)
    expect([...toDecide, ...waitingForOthers, ...decided]).toEqual([])
    expect(await codeOf(decide(person, id))).toBe("not_allowed")
    expect(await codeOf(getRequest(db, await actor(person), id, today))).toBe(
      "not_found"
    )
  }
  expect(await codeOf(decide(teamMember, id))).toBe("not_allowed")
  await withdrawRequest(db, await actor(teamMember), id)
  expect(ids((await lists(manager)).toDecide)).toEqual([])
})

it("goes to HR after the manager, and only HR can finish it", async () => {
  const id = await ask(teamMember, "2027-04-05")
  const details = async (person: number) =>
    getLeaveDetails(db, await actor(person), id, today)
  expect(await details(manager)).toMatchObject({
    canDecide: true,
    goesToHr: true,
    waitingFor: "manager",
    dueOn: addDays(today, 4),
  })
  await decide(manager, id)

  expect(ids((await lists(manager)).toDecide)).toEqual([])
  expect(ids((await lists(manager)).waitingForOthers)).toEqual([id])
  expect(ids((await lists(hr)).toDecide)).toEqual([id])
  expect(await codeOf(decide(manager, id))).toBe("already_decided")
  expect(await details(teamMember)).toMatchObject({
    status: "pending",
    waitingFor: "hr",
    managerApproval: { by: { code: "NZ-0005" } },
    canDecide: false,
    dueOn: addDays(today, 7),
  })

  const refusal = { approve: false, reason: "Too many away" } as const
  await decideLeave(db, await actor(hr), id, refusal, today)
  expect(await details(teamMember)).toMatchObject({
    status: "refused",
    waitingFor: null,
    managerApproval: { by: { code: "NZ-0005" } },
  })
})

it("ends when the manager refuses", async () => {
  const id = await ask(teamMember, "2027-04-05")
  const refusal = { approve: false, reason: "Too busy" } as const
  await decideLeave(db, await actor(manager), id, refusal, today)
  expect(ids((await lists(hr)).toDecide)).toEqual([])
  expect(await codeOf(decide(hr, id))).toBe("already_decided")
})

it("needs another HR person when the manager is in HR", async () => {
  // Person 1 leads person 2. Alone in HR, their answer is the only one.
  const { userId } = await actor(admin)
  const id = await ask(colleague, "2027-04-05")
  const goesToHr = async () =>
    (await getLeaveDetails(db, await actor(hr), id, today)).goesToHr
  expect(await goesToHr()).toBe(false)

  await db.insert(userRoles).values({ userId, role: "hr" })
  expect(await goesToHr()).toBe(true)
  await decide(hr, id)
  expect(await codeOf(decide(hr, id))).toBe("already_decided")
  await decide(admin, id)
  const details = await getLeaveDetails(db, await actor(hr), id, today)
  expect(details.status).toBe("approved")
  await cancel(colleague, id)
  await db
    .delete(userRoles)
    .where(and(eq(userRoles.userId, userId), eq(userRoles.role, "hr")))
})

it("needs only the manager for people in HR, or else an admin", async () => {
  const { userId: usualHr } = await actor(hr)
  const { userId: onlyHr } = await actor(teamMember)
  const isAdmin = eq(users.id, (await actor(admin)).userId)
  const isManager = eq(users.id, (await actor(manager)).userId)
  const switchOff = (who: typeof isAdmin, off: boolean) =>
    db
      .update(users)
      .set({ disabledAt: off ? new Date() : null })
      .where(who)
  const isRole = and(eq(userRoles.role, "hr"), eq(userRoles.userId, usualHr))
  await db.update(userRoles).set({ userId: onlyHr }).where(isRole)

  const id = await ask(teamMember, "2027-04-05")
  const details = async (person: number) =>
    getLeaveDetails(db, await actor(person), id, today)
  expect(await details(manager)).toMatchObject({ goesToHr: false })
  expect(await details(admin)).toMatchObject({ canDecide: false })
  await switchOff(isManager, true)
  expect(await details(admin)).toMatchObject({ canDecide: true })
  await switchOff(isManager, false)

  await switchOff(isAdmin, true)
  expect(await details(teamMember)).toMatchObject({ nobodyCanAnswer: false })
  await switchOff(isManager, true)
  expect(await details(teamMember)).toMatchObject({
    nobodyCanAnswer: true,
    canDecide: false,
  })
  expect(await codeOf(decide(teamMember, id))).toBe("not_allowed")
  await switchOff(isManager, false)
  await decide(manager, id)
  expect((await details(teamMember)).status).toBe("approved")

  await cancel(teamMember, id)
  await switchOff(isAdmin, false)
  await db
    .update(userRoles)
    .set({ userId: usualHr })
    .where(and(eq(userRoles.role, "hr"), eq(userRoles.userId, onlyHr)))
})

it("lets an admin answer for HR while everyone in HR is on leave", async () => {
  const day = addDays(today, 2)
  const id = await ask(teamMember, "2027-05-03")
  await decide(manager, id)
  const waiting = async (on: string) => ids((await lists(admin, on)).toDecide)
  const open = async (person: number, on: string) =>
    getLeaveDetails(db, await actor(person, on), id, on)
  expect(await codeOf(decide(admin, id))).toBe("not_allowed")

  const hrLeave = await ask(hr, day)
  await decide(admin, hrLeave)
  expect(await waiting(today)).toEqual([])
  expect(await codeOf(open(admin, today))).toBe("not_found")
  expect(await waiting(day)).toEqual([id])
  expect(await codeOf(decide(colleague, id, day))).toBe("not_allowed")

  // They don't follow what still waits for a manager, and never their own.
  const early = await ask(4, "2027-05-04", undefined, { on: day })
  const own = await ask(admin, "2027-05-04", undefined, { on: day })
  await decide(manager, own, day)
  expect(await waiting(day)).toEqual([id])
  expect(ids((await lists(admin, day)).waitingForOthers)).toEqual([])
  expect(await codeOf(decide(admin, early, day))).toBe("not_allowed")
  expect(await codeOf(decide(admin, own, day))).toBe("not_allowed")

  await decide(admin, id, day)
  expect((await open(hr, day)).status).toBe("approved")
  expect(await codeOf(cancel(admin, id, day))).toBe("not_allowed")

  await cancel(teamMember, id)
  await cancel(hr, hrLeave)
  await withdrawRequest(db, await actor(4), early)
  await withdrawRequest(db, await actor(admin), own)
})

it("lets the only admin left give both answers while HR is on leave", async () => {
  // Person 1 is in HR and an admin too. Person 6 leads person 2 here.
  const { userId } = await actor(hr)
  await db.insert(userRoles).values({ userId, role: "admin" })
  const { employeeId: adminId } = await actor(admin)
  const { employeeId } = await actor(colleague)
  const job = eq(jobHistory.employeeId, employeeId!)
  const [{ managerId }] = await db.select().from(jobHistory).where(job)
  await db.update(jobHistory).set({ managerId: adminId }).where(job)

  const hrLeave = await ask(hr, today)
  await decide(admin, hrLeave)
  const id = await ask(colleague, "2027-05-03")
  await decide(admin, id)
  const details = await getLeaveDetails(db, await actor(hr), id, today)
  expect(details.status).toBe("approved")

  await cancel(colleague, id)
  await db
    .update(requests)
    .set({ status: "cancelled" })
    .where(eq(requests.id, hrLeave))
  await db.update(jobHistory).set({ managerId }).where(job)
  await db
    .delete(userRoles)
    .where(and(eq(userRoles.userId, userId), eq(userRoles.role, "admin")))
})

it("comes to HR when the manager is late, away or has no login", async () => {
  const id = await ask(teamMember, "2027-05-02")
  const waitsForHr = async (on: string) =>
    ids((await lists(hr, on)).toDecide).includes(id)
  const after = (days: number) => addDays(today, days)
  expect(await waitsForHr(after(3))).toBe(false)
  expect(await waitsForHr(after(4))).toBe(true)

  const managersLeave = await ask(manager, after(2), undefined, {
    type: "Maternity leave",
    on: after(1),
  })
  await decide(hr, managersLeave, after(1))
  expect(await waitsForHr(after(2))).toBe(true)
  await cancel(manager, managersLeave, after(1))
  expect(await waitsForHr(after(2))).toBe(false)

  const [{ id: managerId }] = await db
    .select({ id: employees.id })
    .from(employees)
    .where(eq(employees.number, manager))
  await db
    .update(users)
    .set({ disabledAt: new Date() })
    .where(eq(users.employeeId, managerId))
  expect(await waitsForHr(after(1))).toBe(true)
  await db
    .update(users)
    .set({ disabledAt: null })
    .where(eq(users.employeeId, managerId))
  await withdrawRequest(db, await actor(teamMember), id)
})

it("refuses dates that clash, but not two halves of a day", async () => {
  const day = "2027-06-06"
  const first = await ask(colleague, day, day, { halfDay: "morning" })
  expect(await codeOf(ask(colleague, day))).toBe("already_away")
  expect(await codeOf(ask(colleague, day, day, { halfDay: "morning" }))).toBe(
    "already_away"
  )
  const second = await ask(colleague, day, day, { halfDay: "afternoon" })
  expect(await casual(colleague)).toEqual({ left: 10, waiting: 1 })
  for (const id of [first, second]) {
    await withdrawRequest(db, await actor(colleague), id)
  }
})

it.each([
  ["2027-03-12", "2027-03-13", null, "no_working_days"],
  ["2027-04-04", "2027-04-01", null, "invalid"],
  ["2027-04-04", "2027-04-05", "morning", "invalid"],
  ["2027-01-31", "2027-01-31", null, "invalid"],
  ["2028-03-08", "2028-03-08", null, "invalid"],
  // 11 working days, with 10 in the balance.
  ["2027-04-04", "2027-04-18", null, "not_enough_days"],
])("refuses %s to %s, half %s, as %s", async (from, to, halfDay, code) => {
  expect(await codeOf(ask(colleague, from, to, { halfDay }))).toBe(code)
})

it("splits a leave over the new year between both balances", async () => {
  const on = "2027-12-01"
  const id = await ask(colleague, "2027-12-29", "2028-01-03", { on })
  await decide(hr, id, on)
  // Wednesday and Thursday, then Sunday and Monday.
  expect(await casual(colleague, on)).toEqual({ left: 8, waiting: 0 })
  expect(await casual(colleague, "2028-01-10")).toEqual({ left: 8, waiting: 0 })
})

it("checks the balance again when it is approved", async () => {
  const id = await ask(colleague, "2027-07-04", "2027-07-08")
  await correctBalance(
    { db, actor: await actor(hr), code: "NZ-0002", today },
    { typeId: await typeId("Casual leave"), left: 1, note: "Sample" }
  )
  expect(await codeOf(decide(hr, id))).toBe("not_enough_days")
  await decideLeave(
    db,
    await actor(hr),
    id,
    { approve: false, reason: "No days left" },
    today
  )
  const details = (await getRequest(
    db,
    await actor(colleague),
    id,
    today
  )) as LeaveDetails
  expect(details).toMatchObject({
    status: "refused",
    reason: "No days left",
    decidedBy: { name: "Ayesha Sample", code: "NZ-0001" },
    canCancel: false,
  })
})

it("gives the days back when leave is cancelled", async () => {
  const start = "2027-08-01"
  const before = await casual(admin)
  const id = await ask(admin, start, "2027-08-02")
  await approveFully(id)
  const canCancel = async (person: number, on: string) =>
    (await getLeaveDetails(db, await actor(person, on), id, on)).canCancel

  expect(await canCancel(admin, "2027-07-31")).toBe(true)
  expect(await canCancel(admin, start)).toBe(false)
  expect(await canCancel(manager, start)).toBe(false)
  expect(await codeOf(cancel(admin, id, start))).toBe("not_allowed")
  expect(await codeOf(cancel(colleague, id))).toBe("not_found")

  await cancel(hr, id, start)
  expect(await casual(admin)).toEqual(before)
  expect(await codeOf(cancel(hr, id, start))).toBe("already_decided")
  // The dates are free again.
  expect(await codeOf(ask(admin, start))).toBe("accepted")
})

it("gives the days back that someone didn't take", async () => {
  // From a Sunday to the Monday of the next week, so 6 working days.
  const [start, end] = ["2027-08-08", "2027-08-16"]
  const before = await casual(admin)
  const id = await ask(admin, start, end)
  const shorten = async (person: number, endsOn: string) =>
    shortenLeave(db, await actor(person, end), id, end, { endsOn })
  expect(await codeOf(shorten(hr, start))).toBe("already_decided")
  await approveFully(id)

  expect(await codeOf(shorten(admin, start))).toBe("not_allowed")
  expect(await codeOf(shorten(manager, start))).toBe("not_allowed")
  expect(await codeOf(shorten(colleague, start))).toBe("not_found")
  expect(await codeOf(shorten(hr, end))).toBe("invalid")
  expect(await codeOf(shorten(hr, "2027-08-07"))).toBe("invalid")

  await shorten(hr, "2027-08-09")
  expect(await casual(admin)).toEqual({
    ...before,
    left: before.left! - 2,
  })
  expect(
    await getLeaveDetails(db, await actor(hr, end), id, end)
  ).toMatchObject({ startsOn: start, endsOn: "2027-08-09", days: 2 })
  // The other days are free again, and cancelling gives back only the rest.
  const other = await ask(admin, "2027-08-10")
  await decide(manager, other)
  await cancel(hr, id, end)
  expect((await casual(admin)).left).toBe(before.left)
})

it("shows who is away to the team, and the type only to some", async () => {
  const month = async (person: number) =>
    (
      await getLeaveMonth(db, await actor(person), today, { month: "2027-10" })
    ).away.map(({ employee, typeName, isWaiting }) => [
      employee.code,
      typeName,
      isWaiting,
    ])
  await approveFully(await ask(teamMember, "2027-10-03", "2027-10-04"))
  const second = await ask(admin, "2027-10-04")

  const all = [
    ["NZ-0003", "Casual leave", false],
    ["NZ-0006", "Casual leave", true],
  ]
  expect(await month(hr)).toEqual(all)
  expect(await month(manager)).toEqual(all)
  expect(await month(teamMember)).toEqual([all[0]])
  expect(await month(admin)).toEqual([["NZ-0003", null, false], all[1]])
  expect(await month(colleague)).toEqual([])

  const details = async (person: number) =>
    getLeaveDetails(db, await actor(person), second, today)
  expect((await details(manager)).alsoAway).toEqual([
    { code: "NZ-0003", fullName: "Champa Testwala" },
  ])
  expect(await details(admin)).not.toHaveProperty("alsoAway")
})

it("recounts leave when a holiday is added or removed later", async () => {
  // The next year, where nobody has used any days.
  const on = "2028-01-02"
  const left = (await casual(colleague, on))!
  // Sunday to Thursday, all working days.
  const approved = await ask(colleague, "2028-02-06", "2028-02-10", { on })
  await decide(hr, approved, on)
  const waiting = await ask(admin, "2028-02-07", undefined, { on })
  const halfDay = await ask(teamMember, "2028-02-08", undefined, {
    halfDay: "morning",
    on,
  })
  await decide(manager, halfDay, on)
  await decide(hr, halfDay, on)
  const waitingBefore = (await casual(admin, on))!.waiting
  const halfBefore = (await casual(teamMember, on))!.left!
  expect((await casual(colleague, on))!.left).toBe(left.left! - 5)

  const find = async (person: number, id: string) =>
    (await lists(person, on)).mine.find((request) => request.id === id)!
  expect(await find(colleague, approved)).toMatchObject({
    days: 5,
    daysChangedAt: null,
  })

  // The last of these days is a Friday, which was off already.
  const holiday = { startsOn: "2028-02-07", endsOn: "2028-02-11" }
  await addHoliday(db, await actor(hr), { name: "Sample Eid", ...holiday })
  expect((await casual(colleague, on))!.left).toBe(left.left! - 1)
  expect((await casual(admin, on))!.waiting).toBe(waitingBefore - 1)
  expect((await casual(teamMember, on))!.left).toBe(halfBefore + 0.5)
  expect(await find(colleague, approved)).toMatchObject({
    days: 1,
    daysChangedAt: expect.any(String) as string,
  })
  expect(await find(admin, waiting)).toMatchObject({
    days: 0,
    daysChangedAt: null,
  })

  // The holiday moved, so this day is worked again.
  await removeHoliday(db, await actor(hr), "2028-02-07")
  expect((await casual(colleague, on))!.left).toBe(left.left! - 2)
  expect((await casual(admin, on))!.waiting).toBe(waitingBefore)

  // Only the days that are still used come back.
  await cancel(colleague, approved, on)
  expect((await casual(colleague, on))!.left).toBe(left.left)
  await cancel(teamMember, halfDay, on)
  expect((await casual(teamMember, on))!.left).toBe(halfBefore + 0.5)
})

it("gives back only days that were taken, also after the weekend changed", async () => {
  const on = "2028-01-02"
  const { left } = (await casual(teamMember, on))!
  // Thursday to Sunday, with a weekend inside.
  const id = await ask(teamMember, "2028-02-17", "2028-02-20", { on })
  await decide(manager, id, on)
  await decide(hr, id, on)
  expect((await casual(teamMember, on))!.left).toBe(left! - 2)

  const saturday = "2028-02-19"
  await db.update(officeSettings).set({ weekend: [5] })
  await addHoliday(db, await actor(hr), {
    name: "Sample Saturday",
    startsOn: saturday,
    endsOn: saturday,
  })
  expect((await casual(teamMember, on))!.left).toBe(left! - 2)
  await db.update(officeSettings).set({ weekend: [5, 6] })
})

it("lets HR enter leave for others, but nobody for themselves", async () => {
  const enter = async (person: number, about: number, startsOn: string) =>
    enterLeave(
      { db, actor: await actor(person), code: `NZ-000${about}`, today },
      {
        typeId: await typeId("Casual leave"),
        startsOn,
        endsOn: startsOn,
        halfDay: null,
        note: "By phone",
      }
    )
  const before = await casual(teamMember)
  const id = await enter(hr, teamMember, "2027-02-03")
  const { left } = (await casual(teamMember))!
  expect(left).toBe(before!.left! - 1)
  const details = await getLeaveDetails(db, await actor(manager), id, today)
  expect(details).toMatchObject({
    status: "approved",
    isEntered: true,
    managerApproval: null,
    canDecide: false,
  })

  expect(await codeOf(enter(hr, teamMember, "2027-02-03"))).toBe("already_away")
  expect(await codeOf(enter(hr, teamMember, addDays(today, -91)))).toBe(
    "invalid"
  )
  for (const [person, about] of [
    [hr, hr],
    [manager, teamMember],
    [teamMember, teamMember],
    [admin, teamMember],
  ]) {
    expect(await codeOf(enter(person, about, "2027-02-04"))).toBe("not_allowed")
  }
  // An admin does it for someone in HR.
  await cancel(admin, await enter(admin, hr, "2027-02-04"))
  // HR takes back what was entered by mistake.
  await cancel(hr, id)
  expect((await casual(teamMember))!.left).toBe(before!.left)
})

it("says so when HR is gone after the manager approved", async () => {
  const id = await ask(teamMember, "2027-11-01")
  await decide(manager, id)
  const details = async () =>
    getLeaveDetails(db, await actor(teamMember), id, today)
  expect(await details()).toMatchObject({ nobodyCanAnswer: false })
  const isHr = eq(userRoles.role, "hr")
  const roles = await db.select().from(userRoles).where(isHr)
  await db.delete(userRoles).where(isHr)
  expect(await details()).toMatchObject({ nobodyCanAnswer: true })
  await db.insert(userRoles).values(roles)
  await decide(hr, id)
})

it("shows the balance of the year in which the leave falls", async () => {
  const on = "2027-12-20"
  const id = await ask(admin, "2028-01-10", undefined, { on })
  const balance = async (year?: number) => {
    const context = {
      db,
      actor: await actor(admin, on),
      code: "NZ-0006",
      today: on,
    }
    const { balances } = await getEmployeeLeave(context, { year })
    const { left, waiting } = balances[0]
    return { left, waiting }
  }
  const nextYear = await balance(2028)
  expect(nextYear.waiting).toBeGreaterThanOrEqual(1)
  expect((await balance()).waiting).toBe((await balance(2027)).waiting)
  expect(await codeOf(balance(2030))).toBe("invalid")
  await withdrawRequest(db, await actor(admin, on), id)
  expect(await balance(2028)).toEqual({
    left: nextYear.left,
    waiting: nextYear.waiting - 1,
  })
})
