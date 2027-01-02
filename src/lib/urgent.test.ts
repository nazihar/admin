import { expect, test } from "vitest"

import type { Home } from "../../shared/home"
import type { MemoSummary } from "../../shared/memos"
import type { OfficeSummary } from "../../shared/office-requests"
import type { CorrectionSummary, LeaveSummary } from "../../shared/requests"
import type { TaskSummary } from "../../shared/tasks"
import { findUrgent } from "./urgent"

const today = "2026-03-10"
const sara = { code: "NG-0001", fullName: "Sara Islam" }
const karim = { code: "NG-0002", fullName: "Abdul Karim" }

const home: Home = { notices: [], upcoming: [], awayToday: [], myMissing: [] }
const nothing = { isHr: false, home, requests: [], tasks: [], memos: [] }
const urgent = (waiting: Partial<Parameters<typeof findUrgent>[0]>) =>
  findUrgent({ ...nothing, ...waiting }, today)
const reasons = (waiting: Parameters<typeof urgent>[0]) =>
  urgent(waiting).map(({ why, tone }) => `${why}, ${tone}`)

const leave = (values: Partial<LeaveSummary>): LeaveSummary => ({
  kind: "leave",
  id: "leave",
  status: "pending",
  employee: sara,
  sentAt: "2026-03-08T04:00:00Z",
  decidedAt: null,
  waitingFor: "manager",
  dueOn: "2026-03-15",
  typeName: "Casual leave",
  startsOn: "2026-03-20",
  endsOn: "2026-03-21",
  halfDay: null,
  days: 2,
  daysChangedAt: null,
  ...values,
})

const task = (values: Partial<TaskSummary>): TaskSummary => ({
  id: "task",
  title: "Order new chairs",
  status: "todo",
  priority: "medium",
  dueOn: today,
  assignee: sara,
  team: null,
  giver: { name: "Abdul Karim", code: "NG-0002" },
  needsCheck: false,
  isPrivate: false,
  repeats: null,
  steps: { done: 0, total: 0 },
  closedAt: null,
  news: null,
  project: null,
  isMine: true,
  isGiver: false,
  canTake: false,
  moves: [],
  ...values,
})

const memo = (values: Partial<MemoSummary>): MemoSummary => ({
  id: "memo",
  number: "NG/MEMO/2026/0001",
  subject: "New chairs",
  status: "waiting",
  kind: "sign",
  version: 1,
  initiator: karim,
  waitsFor: sara,
  at: "2026-03-08T04:00:00Z",
  isMine: false,
  isMyTurn: true,
  isApprover: true,
  needsOther: false,
  hasNews: false,
  ...values,
})

const office = (values: Partial<OfficeSummary>): OfficeSummary => ({
  kind: "office",
  id: "office",
  officeKind: "equipment",
  subject: "A second screen",
  status: "new",
  employee: sara,
  sentAt: "2026-03-01T04:00:00Z",
  decidedAt: null,
  hasNews: false,
  needsIt: true,
  ...values,
})

test("leave is urgent when it is about to start", () => {
  const starting = (startsOn: string, endsOn = "2026-03-20") =>
    reasons({ requests: [leave({ startsOn, endsOn })] })
  expect(starting("2026-03-12")).toEqual([])
  expect(starting("2026-03-11")).toEqual(["Starts tomorrow, red"])
  expect(starting(today)).toEqual(["Starts today, red"])
  expect(starting("2026-03-09")).toEqual(["Already started, red"])
  // It is over, so another day of waiting changes nothing.
  expect(starting("2026-03-08", "2026-03-09")).toEqual([])
})

test("a request is urgent from its last day to answer", () => {
  const correction: CorrectionSummary = {
    kind: "attendance_correction",
    id: "correction",
    status: "pending",
    employee: sara,
    // Already the next day at the office.
    sentAt: "2026-03-02T19:00:00Z",
    decidedAt: null,
    waitingFor: "hr",
    dueOn: today,
    correction: "home",
    date: "2026-03-01",
    endsOn: "2026-03-01",
    startedAt: null,
    endedAt: null,
  }
  expect(reasons({ requests: [correction] })).toEqual(["Waiting 7 days, amber"])
  expect(
    reasons({ requests: [{ ...correction, dueOn: "2026-03-11" }] })
  ).toEqual([])
  expect(
    reasons({ requests: [{ ...correction, sentAt: "2026-03-10T04:00:00Z" }] })
  ).toEqual(["Answer today, amber"])
})

test("a change of a record has no last day, so it isn't urgent", () => {
  expect(
    urgent({
      requests: [
        {
          kind: "profile_change",
          id: "change",
          status: "pending",
          employee: sara,
          sentAt: "2026-01-01T04:00:00Z",
          decidedAt: null,
          section: "background",
          fields: [],
        },
      ],
    })
  ).toEqual([])
})

test("only someone's own open task is urgent, once it is due", () => {
  const due = (values: Partial<TaskSummary>) =>
    reasons({ tasks: [task(values)] })
  expect(due({ dueOn: "2026-03-11" })).toEqual([])
  expect(due({ dueOn: null })).toEqual([])
  expect(due({})).toEqual(["Due today, amber"])
  expect(due({ dueOn: "2026-03-09" })).toEqual(["1 day late, red"])
  expect(due({ isMine: false })).toEqual([])
  // Someone else has to check it, or nobody has anything to do.
  expect(due({ status: "to_check" })).toEqual([])
  expect(due({ status: "done", news: "done" })).toEqual([])
})

test("a memo is urgent after two days with the same person", () => {
  expect(reasons({ memos: [memo({})] })).toEqual(["Waiting 2 days, amber"])
  expect(reasons({ memos: [memo({ at: "2026-03-09T04:00:00Z" })] })).toEqual([])
  expect(reasons({ memos: [memo({ isMyTurn: false })] })).toEqual([])
  expect(
    urgent({
      memos: [memo({ isMyTurn: false, isMine: true, status: "returned" })],
    })[0].about
  ).toBe("Your memo was returned to you")
})

test("an office request waits since others last did something", () => {
  expect(reasons({ home: { ...home, officeWork: [office({})] } })).toEqual([
    "Waiting 9 days, amber",
  ])
  const approved = office({ decidedAt: "2026-03-09T04:00:00Z" })
  expect(reasons({ home: { ...home, officeWork: [approved] } })).toEqual([])
})

test("a manager answers for equipment on Home, and IT opens the request", () => {
  const asked = office({ status: "pending", needsIt: false })
  const [manager] = urgent({ requests: [asked] })
  expect(manager).toMatchObject({
    request: asked,
    to: "/approvals/office/office",
  })
  const [it] = urgent({ home: { ...home, officeWork: [office({})] } })
  expect(it.request).toBeUndefined()
  expect(it.to).toBe("/office-requests/office")
})

test("HR hears about an end that passed, but not about their own", () => {
  const upcoming: Home["upcoming"] = [
    { kind: "probation_ends", date: "2026-03-07", employee: karim },
    { kind: "contract_ends", date: "2026-03-07", employee: karim },
    { kind: "contract_ends", date: "2026-03-07", employee: sara },
    { kind: "contract_ends", date: today, employee: karim },
    { kind: "job_change", date: "2026-03-07", employee: karim },
  ]
  const hr = {
    isHr: true,
    ownCode: sara.code,
    home: { ...home, upcoming },
  }
  expect(reasons(hr)).toEqual([
    "Ended 3 days ago, red",
    "Ended 3 days ago, red",
  ])
  expect(new Set(urgent(hr).map(({ id }) => id)).size).toBe(2)
  expect(urgent({ ...hr, isHr: false })).toEqual([])
})

test("admins see a missing backup and a limit that comes near", () => {
  expect(
    reasons({
      home: {
        ...home,
        missedBackup: { lastAt: null },
        nearLimits: [
          { name: "emails", share: 0.72 },
          { name: "neon_hours", share: 0.9 },
        ],
      },
    })
  ).toEqual(["Missing, red", "90% used, red", "72% used, amber"])
})

test("a day without its punches is urgent, with the way to fix it", () => {
  const attendance = {
    today: { firstAt: null, isNotIn: true, isAsked: false },
    missing: { date: "2026-03-09", at: "09:02" as string | null },
    team: null,
    silentSince: null,
  }
  // Today isn't in the list, because it has a button at the top.
  expect(urgent({ attendance })).toMatchObject([
    {
      title: "Punch missing",
      about: "Only one punch, at 9:02 am",
      why: "Yesterday",
      action: { to: "/attendance/change?date=2026-03-09" },
    },
  ])
  const missing = { date: "2026-03-05", at: null }
  expect(urgent({ attendance: { ...attendance, missing } })).toMatchObject([
    { title: "No punches", why: "5 March 2026" },
  ])
})

test("a silent device is urgent", () => {
  const attendance = {
    today: null,
    missing: null,
    team: null,
    silentSince: "2026-03-09T04:12:00Z",
  }
  expect(reasons({ attendance })).toEqual(["Not connected, red"])
})

test("red comes first, and then what presses most", () => {
  expect(
    reasons({
      requests: [
        leave({ id: "1", startsOn: "2026-03-11" }),
        leave({ id: "2", startsOn: today }),
        leave({ id: "3", dueOn: today, sentAt: "2026-03-03T04:00:00Z" }),
      ],
      tasks: [task({ id: "4" }), task({ id: "5", dueOn: "2026-03-05" })],
    })
  ).toEqual([
    "5 days late, red",
    "Starts today, red",
    "Starts tomorrow, red",
    "Waiting 7 days, amber",
    "Due today, amber",
  ])
})
