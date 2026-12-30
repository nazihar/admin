import { eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it, vi } from "vitest"

import { addDays, workingDates } from "../shared/leave-days"
import { officeToday } from "../shared/today"
import { findActor } from "../worker/actor"
import { getAttendanceTeam } from "../worker/attendance"
import { getHome } from "../worker/home"
import { getHomeAttendance } from "../worker/home-attendance"
import { getBalanceSheet } from "../worker/leave-import"
import { getLeaveSettings } from "../worker/leave-settings"
import { getMemo, listMemos, listWaitingMemos } from "../worker/memos"
import { getProject, listProjects } from "../worker/projects"
import { listTasks, listTeamTasks } from "../worker/tasks"
import { tellLateRequests, listRequests } from "../worker/request-lists"
import {
  addNotices,
  addOfficeWork,
  addPunchesUntil,
  addProjects,
  addTasks,
  fillTestSite,
} from "./fill-test-site"
import { addMemos, addMemosOfOtherKinds, addMemoTemplate } from "./sample-memos"
import { addSampleData, addSamplePunches, sampleSignIn } from "./sample-data"
import { emails, employees, notices, punches, requests, users } from "./schema"
import { freshDatabase } from "./test-database"
import { morePeople, sampleCorrections, sampleLeave } from "./test-site-people"

const { db, close } = await freshDatabase()
afterAll(close)

const today = officeToday()
const idKey = "a made-up key that is only for this test, and long"
const owner = async () => (await findActor(db, sampleSignIn(1), today))!

beforeAll(async () => {
  await addSampleData(db)
  await addSamplePunches(db)
  // Emails to example.com are never saved, and this one is like the owner's.
  await db
    .update(users)
    .set({ email: "owner@office.test" })
    .where(eq(users.authUserId, sampleSignIn(1)))
  expect(await fillTestSite(db, today, idKey)).toBe(true)
  await addPunchesUntil(db, new Date())
})

it("adds everything once", async () => {
  expect(await db.$count(employees)).toBe(8 + morePeople.length)
  const profileChanges = 4
  expect(await db.$count(requests)).toBe(
    sampleLeave.length + sampleCorrections.length + profileChanges
  )

  const count = await db.$count(punches)
  expect(await fillTestSite(db, today, idKey)).toBe(false)
  await addPunchesUntil(db, new Date())
  expect(await db.$count(punches)).toBe(count)
})

it("gives the owner something to answer and to look at", async () => {
  const actor = await owner()
  const { toDecide, mine } = await listRequests(db, actor, today)
  expect(toDecide.length).toBeGreaterThanOrEqual(8)
  expect(new Set(mine.map(({ status }) => status))).toEqual(
    new Set(["approved", "pending", "withdrawn"])
  )
  const home = await getHome(db, actor, today)
  expect(home.awayToday).not.toEqual([])
  expect(home.upcoming).not.toEqual([])
})

it("adds notices only once, also after they are removed", async () => {
  expect(await addNotices(db, today)).toBe(true)
  const { notices: shown } = await getHome(db, await owner(), today)
  expect(shown.map(({ isNew }) => isNew)).toEqual([true, true])
  await db.delete(notices)
  expect(await addNotices(db, today)).toBe(false)
})

it("adds tasks only once, for the owner and their team", async () => {
  expect(await addTasks(db, today)).toBe(true)
  expect(await addTasks(db, today)).toBe(false)
  const context = { db, actor: await owner(), today }
  const { mine, given, following } = await listTasks(context)
  expect(mine.length).toBeGreaterThanOrEqual(5)
  expect(given.map(({ status }) => status)).toContain("to_check")
  expect(following).toHaveLength(1)
  const { tasks } = await listTeamTasks(context)
  expect(tasks.length).toBeGreaterThanOrEqual(3)
})

it("adds projects only once, for the owner to try", async () => {
  expect(await addProjects(db, today)).toBe(true)
  expect(await addProjects(db, today)).toBe(false)
  const context = { db, actor: await owner(), today }
  const found = (await listProjects(context)).filter(({ kind }) => !kind)
  expect(found.map(({ isOwner, isMember }) => [isOwner, isMember])).toEqual([
    [true, true],
    [false, true],
  ])
  const { tasks } = await getProject(context, found[0].id)
  expect(new Set(tasks.map(({ status }) => status))).toEqual(
    new Set(["todo", "in_progress", "to_check", "done"])
  )
})

it("has projects for people who join and leave", async () => {
  const context = { db, actor: await owner(), today }
  const found = (await listProjects(context)).filter(({ kind }) => kind)
  expect(found.map(({ name, closedAt }) => [name, closedAt !== null])).toEqual([
    ["Joining: Quazi Newperson", false],
    ["Joining: Rima Placeholder", false],
    ["Joining: Zahid Testperson", true],
    ["Leaving: Omar Exampleson", false],
  ])
})

it("adds office requests and shared equipment only once", async () => {
  expect(await addOfficeWork(db, today)).toBe(true)
  expect(await addOfficeWork(db, today)).toBe(false)
  const actor = await owner()
  expect(actor.roles).toContain("it")
  const { officeWork, endingWarranties } = await getHome(db, actor, today)
  expect(officeWork?.map(({ subject }) => subject)).toEqual([
    "A laptop for field work",
    "I can't open the shared drive",
    "The keyboard misses letters",
  ])
  expect(endingWarranties?.map(({ tag }) => tag)).toEqual(["SAMPLE-PR-01"])
  const { toDecide, mine } = await listRequests(db, actor, today)
  expect(toDecide.filter(({ kind }) => kind === "office")).toHaveLength(1)
  expect(mine.filter(({ kind }) => kind === "office")).toMatchObject([
    { status: "in_progress", hasNews: true },
  ])
})

it("keeps every balance above zero", async () => {
  const { people } = await getBalanceSheet(db, await owner(), today)
  const balances = people.flatMap(({ left }) => Object.values(left))
  expect(balances.length).toBeGreaterThan(0)
  for (const balance of balances) expect(balance).toBeGreaterThanOrEqual(0)
})

it("never emails the owner, also when nobody answers", async () => {
  await tellLateRequests(db, today)
  await tellLateRequests(db, addDays(today, 60))
  expect(await db.$count(emails)).toBe(0)
})

it("adds the attendance of later days", async () => {
  const { weekend, holidays } = await getLeaveSettings(db)
  const [day] = workingDates(addDays(today, 1), addDays(today, 30), {
    weekend,
    holidays: new Set(holidays.map(({ date }) => date)),
  })
  await addPunchesUntil(db, new Date(`${day}T20:00:00+06:00`))
  const now = new Date(`${day}T10:30:00+06:00`)
  const { people } = await getAttendanceTeam(
    db,
    await owner(),
    day,
    { date: day },
    now
  )
  const present = people.filter(({ day }) => day.firstAt !== null)
  expect(present.length).toBeGreaterThan(people.length / 2)

  // The owner forgot to punch, and before that the way out.
  const device = {
    serial: "Sample",
    seenAt: now.toISOString(),
    punchedAt: now.toISOString(),
    problemAt: null,
  }
  const home = await getHomeAttendance(
    db,
    await owner(),
    day,
    { devices: [device] },
    now
  )
  expect(home.today).toEqual({ firstAt: null, isNotIn: true, isAsked: false })
  expect(home.missing).not.toBeNull()
  expect(home.team!.notIn).toBeGreaterThan(0)
})

it("gives the owner memos to sign, to change and to read", async () => {
  const sent = new Map<string, Uint8Array>()
  const storage = {
    secret: idKey,
    store: {
      uploadAddress: (id: string) =>
        Promise.resolve(`https://files.test/${id}`),
      openAddress: (id: string) => Promise.resolve(`https://files.test/${id}`),
      sizeOf: (id: string) => Promise.resolve(sent.get(id)?.length ?? null),
      read: () => Promise.reject(new Error("Not part of this test")),
      write: () => Promise.reject(new Error("Not part of this test")),
      remove: () => Promise.resolve(),
    },
  }
  vi.stubGlobal("fetch", (address: string, { body }: { body: Uint8Array }) => {
    sent.set(address.slice(-36), body)
    return Promise.resolve(new Response())
  })
  try {
    expect(await addMemos(db, today, null)).toBe(false)
    expect(await addMemos(db, today, storage)).toBe(true)
    expect(await addMemos(db, today, storage)).toBe(false)
    expect(await addMemosOfOtherKinds(db, today, storage)).toBe(true)
    expect(await addMemosOfOtherKinds(db, today, storage)).toBe(false)
    expect(await addMemoTemplate(db, storage)).toBe(true)
    expect(await addMemoTemplate(db, storage)).toBe(false)
  } finally {
    vi.unstubAllGlobals()
  }
  // Five documents, the owner's Word file, and the two of the template.
  expect(sent.size).toBe(8)

  const context = { db, actor: await owner(), today }
  const all = await listMemos(context)
  expect(all.map(({ status }) => status).sort()).toEqual([
    "approved",
    "paper",
    "returned",
    "waiting",
    "waiting",
  ])
  const waiting = await listWaitingMemos(context)
  const toSign = waiting.find(
    ({ isMyTurn, kind }) => isMyTurn && kind === "sign"
  )!
  expect(toSign.subject).toBe("Twelve chairs for the training room")
  const toApprove = waiting.find(({ kind }) => kind === "approve")
  expect(toApprove).toMatchObject({ isMyTurn: true })
  const onPaper = all.find(({ kind }) => kind === "paper")!
  expect(await getMemo(context, onPaper.id)).toMatchObject({
    canAddPaper: true,
    versions: [{ steps: [{ box: null }, { box: null }, { box: null }] }],
  })
  const returned = all.find(({ status }) => status === "returned")!
  expect(await getMemo(context, returned.id)).toMatchObject({
    isMine: true,
    canPrepare: true,
    canReview: true,
  })
})
