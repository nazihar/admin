import {
  and,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lte,
  ne,
  not,
  or,
  sql,
} from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import {
  emails,
  employees,
  employmentTerms,
  holidays,
  news,
  officeSettings,
  tasks,
  userRoles,
  users,
} from "../db/schema"
import type { Role } from "../shared/access"
import { formatDate } from "../shared/format-date"
import { addDays, workingDates } from "../shared/leave-days"
import {
  limitConsequences,
  limitLabels,
  percent,
  shareToWarnAbout,
  usageLevels,
} from "../shared/limits"
import { newsKind, type EmailWay, type NewsKind } from "../shared/notifications"
import { officeToday } from "../shared/today"
import type { Actor } from "./actor"
import { isAwayOn } from "./approvers"
import { currentStatuses } from "./current"
import type { Database } from "./database"
import { findEndingWarranties } from "./equipment"
import { worksForIt } from "./has-role"
import { askingKinds } from "./news"
import { findOfficeWork } from "./office-requests"
import { listRequests } from "./request-lists"
import { findWays, hasRealAddress } from "./save-email"
import { isOverdue, readUsage } from "./usage"

// One email in the morning of a working day for each person, only if there is
// something to tell: what waits too long for them, warnings, what is new since
// the last one, and what is due. It says who and how many, and never what a
// request, task or memo is about.

/** Leaves room for what happens later that day. */
const mostMornings = 60
/** After a long leave, only the last days still matter. */
const daysBack = 14
const daysBetweenWarnings = 7
const daysBeforeEnd = 14

const day = 24 * 60 * 60 * 1000

type Line = {
  /** Without a full stop. */
  text: string
  path: string
  /** It comes even if they don't want the morning email. */
  isFixed?: true
  /** What was told, so that it is told once. */
  topic?: string
}

type Office = { weekend: number[]; holidays: Set<string> }

export type MorningSettings = {
  /** How many emails a day may be sent. */
  most: number
  /** When the attendance device called last, if there is one. */
  deviceSeenAt?: string | null
}

export async function emailMornings(
  db: Database,
  today: string,
  { most, deviceSeenAt = null }: MorningSettings,
  now = new Date()
): Promise<void> {
  const [settings] = await db.select().from(officeSettings)
  const daysOff = await db.select({ date: holidays.date }).from(holidays)
  const office = {
    weekend: settings.weekend,
    holidays: new Set(daysOff.map(({ date }) => date)),
  }
  if (workingDates(today, today, office).length === 0) return

  const people = await findReaders(db, today)
  if (people.length === 0) return
  const wayOf = await findWays(db)
  const fresh = await findNews(db, now)
  const due = await findDueTasks(db, today)
  const told = await findTold(db)
  const warnings = [
    ...(await findWarnings(db)),
    ...findSilence(deviceSeenAt, today, office),
  ]
  const ending =
    wayOf("dates_ending") === "never" ? [] : await findEndings(db, today)
  const warranties =
    wayOf("warranty_ending") === "never"
      ? []
      : await findEndingWarranties(db, today)

  const written = []
  for (const person of people) {
    const theirs = fresh.filter(({ userId }) => userId === person.userId)
    const wasTold = (topic: string, days?: number) =>
      told.some(
        (one) =>
          one.userId === person.userId &&
          one.topics.includes(topic) &&
          (!days || one.at.getTime() > now.getTime() - days * day)
      )
    const late = await findLate(db, today, person, theirs, {
      office,
      reminderDays: settings.reminderDays,
    })
    const lines: Line[] = [...lateLines(late, settings.reminderDays)]
    lines.push(
      ...warnings.filter(
        ({ topic, roles }) =>
          roles.some((role) => person.roles.includes(role)) &&
          !wasTold(
            topic,
            topic.startsWith("device") ? undefined : daysBetweenWarnings
          )
      )
    )

    const mine = due.filter(
      ({ assigneeId, givenBy }) =>
        person.employeeId !== null &&
        assigneeId === person.employeeId &&
        givenBy !== person.userId
    )
    const oldest = new Date(now.getTime() - daysBack * day)
    const since =
      person.summedAt && person.summedAt > oldest ? person.summedAt : oldest
    // What was due since the last email is overdue for the first time now.
    const overdue = mine.filter(
      ({ dueOn }) => dueOn! < today && dueOn! >= officeToday(since)
    )
    const forNow = mine.filter(({ dueOn }) => dueOn === today)
    if (person.wantsMorning) {
      if (wayOf("task_due") !== "never") {
        lines.push(...dueLines(overdue.length, "overdue"))
        lines.push(...dueLines(forNow.length, "due today"))
      }
      const counted = new Set(
        [...overdue, ...forNow].map(({ id }) => `/tasks/${id}`)
      )
      lines.push(
        ...newsLines(
          theirs.filter(
            (one) =>
              belongsInMorning(one, wayOf) &&
              !counted.has(one.path) &&
              !late.includes(one)
          )
        )
      )
      if (person.roles.includes("hr")) {
        lines.push(
          ...endingLines(
            ending.filter(
              ({ employeeId, topic }) =>
                employeeId !== person.employeeId && !wasTold(topic)
            )
          )
        )
      }
      if (person.doesItWork) {
        lines.push(
          ...warrantyLines(warranties).filter(({ topic }) => !wasTold(topic))
        )
      }
    }
    written.push({ person, theirs, late, lines, overdue: overdue.length })
  }

  // When there are too many, whoever is late or needed hears first.
  const toSend = written
    .filter(({ lines }) => lines.length > 0)
    .sort(
      (one, other) =>
        Number(isNeeded(other.lines)) - Number(isNeeded(one.lines)) ||
        other.overdue - one.overdue
    )
  const room = Math.min(mostMornings, Math.floor((most * 2) / 3))
  const later = new Set(toSend.slice(room))
  const done = written.filter((one) => !later.has(one))
  const doneIds = done.map(({ person }) => person.userId)

  await db.transaction(async (tx) => {
    if (doneIds.length > 0) {
      // What yesterday had no room for is part of this email now.
      const together = done
        .filter(({ person }) => person.wantsMorning)
        .map(({ person }) => person.userId)
      if (together.length > 0) {
        await tx
          .delete(emails)
          .where(
            and(
              inArray(emails.userId, together),
              eq(emails.kind, "news"),
              eq(emails.mustAct, false),
              lte(emails.createdAt, now),
              isNull(emails.sentAt),
              isNull(emails.failedAt)
            )
          )
      }
      await tx
        .update(news)
        .set({ summedAt: now })
        .where(
          and(
            inArray(news.userId, doneIds),
            isNull(news.summedAt),
            lte(news.at, now)
          )
        )
      await tx
        .update(users)
        .set({ tasksSummedAt: now })
        .where(inArray(users.id, doneIds))
    }
    const reminded = done.flatMap(({ late }) => late.map(({ id }) => id))
    if (reminded.length > 0) {
      await tx
        .update(news)
        .set({ remindedAt: now })
        .where(inArray(news.id, reminded))
    }
    for (const { person, lines } of toSend.slice(0, room)) {
      await tx
        .insert(emails)
        .values({ userId: person.userId, ...emailOf(lines) })
    }
  })
}

const isNeeded = (lines: Line[]) => lines.some(({ isFixed }) => isFixed)

function emailOf(lines: Line[]) {
  const [first] = lines
  const isOne = lines.length === 1
  const texts = lines.map(({ text }) => `${text}.`)
  if (!lines.every(({ isFixed }) => isFixed)) {
    texts.push(
      "You can switch off this morning email in the tool: press the bell, then Settings."
    )
  }
  return {
    kind: "morning" as const,
    subject: isOne ? first.text : "What is new and due this morning",
    text: texts.join("\n"),
    button: isOne ? "See the details" : "Open the tool",
    path: isOne ? first.path : "/",
    mustAct: isNeeded(lines),
    topics: lines.flatMap(({ topic }) => (topic ? topic.split(" ") : [])),
  }
}

// Who gets one.

type Reader = Actor & {
  wantsMorning: boolean
  summedAt: Date | null
  doesItWork: boolean
}

/** Everyone who works today and has used their login. */
async function findReaders(db: Database, today: string): Promise<Reader[]> {
  const statuses = currentStatuses(db, today)
  const rows = await db
    .select({
      userId: users.id,
      employeeId: users.employeeId,
      wantsMorning: users.wantsTaskSummary,
      summedAt: users.tasksSummedAt,
      roles: sql<Role[]>`array(
        select ${userRoles.role}::text from ${userRoles}
        where ${userRoles.userId} = ${users.id}
      )`,
    })
    .from(users)
    .leftJoin(statuses, eq(statuses.employeeId, users.employeeId))
    .where(
      and(
        isNull(users.disabledAt),
        isNotNull(users.authUserId),
        or(isNull(statuses.status), ne(statuses.status, "left")),
        hasRealAddress,
        not(isAwayOn(users.employeeId, today, { onlyWholeDays: true }))
      )
    )
  const people = []
  for (const row of rows) {
    people.push({ ...row, doesItWork: await worksForIt(db, row, today) })
  }
  return people
}

/** What earlier morning emails told. They are kept for a month. */
const findTold = (db: Database) =>
  db
    .select({
      userId: emails.userId,
      topics: emails.topics,
      at: emails.createdAt,
    })
    .from(emails)
    .where(sql`cardinality(${emails.topics}) > 0`)

// News.

/** What nobody did yet, with the email of its own if there was one. */
async function findNews(db: Database, now: Date) {
  const byUser = alias(users, "by_user")
  const isWaiting = sql<boolean>`(${emails.sentAt} is null
    and ${emails.failedAt} is null and not ${emails.mustAct})`
  const email = db
    .select({ isWaiting: isWaiting.as("is_waiting") })
    .from(emails)
    .where(
      and(
        eq(emails.userId, news.userId),
        eq(emails.path, news.path),
        eq(emails.newsKind, news.kind),
        // Saved together, so they have the same time. One that still waits can
        // also stand for later news.
        or(gte(emails.createdAt, news.at), isWaiting)
      )
    )
    .orderBy(desc(isWaiting))
    .limit(1)
    .as("email")
  return db
    .select({
      id: news.id,
      userId: news.userId,
      kind: news.kind,
      text: news.text,
      path: news.path,
      at: news.at,
      readAt: news.readAt,
      summedAt: news.summedAt,
      remindedAt: news.remindedAt,
      by: sql<string | null>`coalesce(${employees.fullName}, ${byUser.email})`,
      /** Empty if it had no email of its own. */
      isEmailWaiting: email.isWaiting,
    })
    .from(news)
    .leftJoin(byUser, eq(byUser.id, news.byUserId))
    .leftJoin(employees, eq(employees.id, byUser.employeeId))
    .leftJoinLateral(email, sql`true`)
    .where(
      and(
        isNull(news.doneAt),
        gt(news.at, new Date(now.getTime() - daysBack * day))
      )
    )
    .orderBy(news.id)
}

type FoundNews = Awaited<ReturnType<typeof findNews>>[number]

const belongsInMorning = (
  { kind, readAt, summedAt, isEmailWaiting }: FoundNews,
  wayOf: (kind: NewsKind) => EmailWay
) =>
  !readAt &&
  !summedAt &&
  // One that yesterday had no room for comes now.
  (isEmailWaiting ?? wayOf(kind) === "morning")

const sentenceOf = ({ by, text }: FoundNews) => (by ? `${by} ${text}` : text)

/** Each kind of news is one line, in the order of the list of kinds. */
function newsLines(all: FoundNews[]): Line[] {
  const kinds = [...new Set(all.map(({ kind }) => kind))]
  return kinds.flatMap((kind) => {
    const theirs = all.filter((one) => one.kind === kind)
    // Each says who left, and how many tasks.
    if (theirs.length === 1 || kind === "task_handed_over") {
      return theirs.map((one) => ({ text: sentenceOf(one), path: one.path }))
    }
    return { text: severalOf(kind, theirs), path: "/" }
  })
}

function severalOf(kind: NewsKind, all: FoundNews[]): string {
  const names = listNames(all.map(({ by }) => by ?? "Someone"))
  if (kind === "task_given") return `${names} gave you tasks`
  if (kind === "task_named") return `${names} named you in comments`
  if (kind === "task_to_check") {
    return `${all.length} tasks from ${names} wait for your check`
  }
  if (kind === "task_sent_back") {
    return `${names} sent ${all.length} tasks back to you`
  }
  return `${all.length} ${newsKind(kind).many ?? "things are new"}`
}

function listNames(all: string[]): string {
  const names = [...new Set(all)]
  if (names.length > 3) return `${names.length} people`
  return names.length === 1
    ? names[0]
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
}

// What waits too long for someone.

/** Handing out work isn't asking for an answer. */
const toAnswer = askingKinds.filter(
  (kind) => !kind.startsWith("task_") && kind !== "document_sent"
)

/**
 * What they were asked to answer or sign long ago and still can. There is a
 * reminder only if one of them is late for the first time.
 */
async function findLate(
  db: Database,
  today: string,
  person: Reader,
  theirs: FoundNews[],
  { office, reminderDays }: { office: Office; reminderDays: number }
): Promise<FoundNews[]> {
  const isLate = ({ at }: FoundNews) =>
    workingDates(addDays(officeToday(at), 1), addDays(today, -1), office)
      .length >= reminderDays
  const late = theirs.filter(
    (one) => toAnswer.includes(one.kind) && isLate(one)
  )
  if (late.every(({ remindedAt }) => remindedAt)) return []

  // The same lists as on their pages, so it follows who has to answer now.
  const { toDecide } = await listRequests(db, person, today)
  const officeWork = person.doesItWork ? await findOfficeWork(db, today) : []
  const canAnswer = new Set([...toDecide, ...officeWork].map(({ id }) => id))
  const waiting = new Map(
    late
      .filter(
        ({ kind, path }) =>
          kind === "memo_turn" || canAnswer.has(path.split("/").at(-1)!)
      )
      .map((one) => [one.path, one])
  )
  return [...waiting.values()].some(({ remindedAt }) => !remindedAt)
    ? [...waiting.values()]
    : []
}

function lateLines(late: FoundNews[], days: number): Line[] {
  if (late.length === 0) return []
  const long = `more than ${days} working ${days === 1 ? "day" : "days"}`
  const [first] = late
  if (late.length === 1) {
    const text = `${sentenceOf(first)}, and has waited for you for ${long}`
    return [{ text, path: first.path, isFixed: true }]
  }
  const memos = late.filter(({ kind }) => kind === "memo_turn").length
  const what =
    memos === 0
      ? "requests"
      : memos === late.length
        ? "memos"
        : "requests and memos"
  const text = `${late.length} ${what} have waited for you for ${long}`
  return [{ text, path: "/", isFixed: true }]
}

// Warnings.

type Warning = Line & { topic: string; roles: Role[] }

async function findWarnings(db: Database): Promise<Warning[]> {
  const { limits, lastBackup } = await readUsage(db)
  const about = {
    path: "/usage",
    isFixed: true as const,
    roles: ["admin" as const],
  }
  const warnings = limits.flatMap(({ name, used }) => {
    const share = shareToWarnAbout(name, used)
    if (share < usageLevels.warn) return []
    const level =
      share >= usageLevels.urgent ? usageLevels.urgent : usageLevels.warn
    const state =
      name === "cloudflare_stopped"
        ? `: ${share} this week`
        : ` is at ${percent(share)} of what is free`
    return {
      ...about,
      text: `${limitLabels[name]}${state}. ${limitConsequences[name].replace(/\.$/, "")}`,
      topic: `limit:${name}:${level}`,
    }
  })
  if (!lastBackup || !isOverdue(lastBackup)) return warnings
  return [
    ...warnings,
    {
      ...about,
      text: "A nightly backup is missing. The Backup page on GitHub shows what went wrong",
      topic: "backup",
    },
  ]
}

/** A device that didn't call on a whole working day, told once. */
function findSilence(
  seenAt: string | null,
  today: string,
  office: Office
): Warning[] {
  if (!seenAt) return []
  const seenOn = officeToday(new Date(seenAt))
  if (seenOn >= today) return []
  const missed = workingDates(addDays(seenOn, 1), addDays(today, -1), office)
  if (missed.length === 0) return []
  return [
    {
      text: `The attendance device hasn't connected since ${formatDate(seenOn)}. Check its power and network`,
      path: "/attendance",
      isFixed: true,
      topic: `device:${seenOn}`,
      roles: ["hr", "admin"],
    },
  ]
}

// Dates.

const findDueTasks = (db: Database, today: string) =>
  db
    .select({
      id: tasks.id,
      assigneeId: tasks.assigneeId,
      givenBy: tasks.givenBy,
      dueOn: tasks.dueOn,
    })
    .from(tasks)
    .where(
      and(
        inArray(tasks.status, ["todo", "in_progress"]),
        // What people keep to themselves is nobody's news.
        eq(tasks.isPrivate, false),
        lte(tasks.dueOn, today),
        gte(tasks.dueOn, addDays(today, -daysBack))
      )
    )

const dueLines = (count: number, how: string): Line[] =>
  count === 0
    ? []
    : [
        {
          text: `${count} ${count === 1 ? "task is" : "tasks are"} ${how}`,
          path: "/tasks",
        },
      ]

/** Probations and contracts, first two weeks before and then once they ended. */
async function findEndings(db: Database, today: string) {
  const statuses = currentStatuses(db, today)
  const rows = await db
    .select({
      employeeId: employees.id,
      status: statuses.status,
      probationEnd: employmentTerms.probationEnd,
      contractEnd: employmentTerms.contractEnd,
    })
    .from(employees)
    .innerJoin(statuses, eq(statuses.employeeId, employees.id))
    .innerJoin(employmentTerms, eq(employmentTerms.employeeId, employees.id))
    .where(ne(statuses.status, "left"))
  const until = addDays(today, daysBeforeEnd)
  return rows.flatMap(({ employeeId, status, probationEnd, contractEnd }) =>
    [status === "probation" ? probationEnd : null, contractEnd]
      .filter((date) => date !== null && date <= until)
      .map((date) => {
        const isOver = date! < today
        return {
          employeeId,
          isOver,
          topic: `${isOver ? "ended" : "ends"}:${employeeId}:${date}`,
        }
      })
  )
}

/** It doesn't say whose, because that is between them and HR. */
const endingLines = (all: Awaited<ReturnType<typeof findEndings>>): Line[] =>
  [false, true].flatMap((isOver) => {
    const some = all.filter((one) => one.isOver === isOver)
    if (some.length === 0) return []
    const [what, verb] =
      some.length === 1
        ? ["1 probation or contract", "ends"]
        : [`${some.length} probations or contracts`, "end"]
    return {
      text: isOver
        ? `${what} ended without a decision`
        : `${what} ${verb} within ${daysBeforeEnd} days`,
      path: "/",
      topic: some.map(({ topic }) => topic).join(" "),
    }
  })

const warrantyLines = (
  warranties: Awaited<ReturnType<typeof findEndingWarranties>>
) =>
  warranties.map(({ id, name, endsOn }) => ({
    text: `The warranty of ${name} ends on ${formatDate(endsOn)}`,
    path: `/equipment/${id}`,
    topic: `warranty:${id}:${endsOn}`,
  }))
