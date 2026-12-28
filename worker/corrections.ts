import { and, asc, desc, eq, gte, inArray, lte, type SQL } from "drizzle-orm"
import { z } from "zod"

import {
  activityLog,
  attendanceCorrections,
  employees,
  requests,
  users,
} from "../db/schema"
import { daysToCorrect, daysToEnter } from "../shared/attendance"
import { formatDate } from "../shared/format-date"
import { addDays } from "../shared/leave-days"
import type { CorrectionSummary } from "../shared/requests"
import { officeToday } from "../shared/today"
import { correctionLabels } from "../shared/words"
import { requireHr, type Actor } from "./actor"
import { approversOf, canDecideForTeam } from "./approvers"
import { findDays } from "./attendance"
import { getAttendanceSettings } from "./attendance-settings"
import type { Database } from "./database"
import { log, openRecord, type Context } from "./editing"
import { tellEntered, tellNewRequest } from "./emails"
import { parseInput } from "./input"
import { tell } from "./news"
import { Refusal } from "./refusal"
import {
  answerTeamRequest,
  decisionDetails,
  enteredBy,
  waitingState,
} from "./team-requests"
import type { Decision } from "./requests"

/** HR steps in when the manager hasn't answered for this long. */
const daysToAnswer = 7

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const shared = {
  /** The first day. */
  date: z.iso.date(),
  note: z.string().trim().min(1).max(500),
}
const newCorrection = z.discriminatedUnion("kind", [
  z
    .strictObject({
      kind: z.literal("times"),
      startedAt: clock,
      /** Only today can do without, because it isn't over. */
      endedAt: clock.nullable(),
      ...shared,
    })
    .refine(({ startedAt, endedAt }) => !endedAt || startedAt < endedAt, {
      path: ["endedAt"],
    }),
  z
    .strictObject({
      kind: z.enum(["home", "visit"]),
      /** Left out for a single day. */
      endsOn: z.iso.date().optional(),
      ...shared,
    })
    .refine(({ date, endsOn = date }) => date <= endsOn, { path: ["endsOn"] }),
])

const lastDayOf = (correction: z.infer<typeof newCorrection>) =>
  correction.kind === "times"
    ? correction.date
    : (correction.endsOn ?? correction.date)

function requireEnd(correction: z.infer<typeof newCorrection>, today: string) {
  const { kind, date } = correction
  if (kind === "times" && !correction.endedAt && date !== today) {
    throw new Refusal("invalid", ["endedAt"])
  }
}

/** Corrections with any day between two dates. */
export const touchesDays = (from: string, to: string) =>
  and(
    lte(attendanceCorrections.date, to),
    gte(attendanceCorrections.endsOn, from)
  )

/** The days of a correction that are between two dates. */
export function daysWithin(
  { date, endsOn }: { date: string; endsOn: string },
  from: string,
  to: string
): string[] {
  const days: string[] = []
  const last = endsOn < to ? endsOn : to
  for (let day = date > from ? date : from; day <= last; day = addDays(day, 1))
    days.push(day)
  return days
}

/** Pending requests of one person for days between two dates, by date. */
export async function waitingCorrections(
  db: Database,
  employeeId: string,
  from: string,
  to: string
): Promise<Record<string, string>> {
  const rows = await db
    .select({
      date: attendanceCorrections.date,
      endsOn: attendanceCorrections.endsOn,
      id: requests.id,
    })
    .from(requests)
    .innerJoin(
      attendanceCorrections,
      eq(attendanceCorrections.requestId, requests.id)
    )
    .where(
      and(
        eq(requests.employeeId, employeeId),
        eq(requests.status, "pending"),
        touchesDays(from, to)
      )
    )
  return Object.fromEntries(
    rows.flatMap(({ id, ...days }) =>
      daysWithin(days, from, to).map((day) => [day, id])
    )
  )
}

/** Who of these people has a pending request for a day. */
export async function peopleWaiting(
  db: Database,
  employeeIds: string[],
  date: string
): Promise<Set<string>> {
  const rows = await db
    .select({ employeeId: requests.employeeId })
    .from(requests)
    .innerJoin(
      attendanceCorrections,
      eq(attendanceCorrections.requestId, requests.id)
    )
    .where(
      and(
        inArray(requests.employeeId, employeeIds),
        eq(requests.status, "pending"),
        touchesDays(date, date)
      )
    )
  return new Set(rows.map(({ employeeId }) => employeeId))
}

export async function requestCorrection(
  db: Database,
  actor: Actor,
  today: string,
  input: unknown
): Promise<string> {
  const { employeeId } = actor
  if (employeeId === null) throw new Refusal("not_allowed")

  return db.transaction(async (tx) => {
    // Locked, so that two requests for one day can't be sent at once.
    const [person] = await tx
      .select()
      .from(employees)
      .where(eq(employees.id, employeeId))
      .for("update")
    const requestId = await saveCorrection(
      tx,
      person,
      today,
      daysToCorrect,
      input
    )
    await log(tx, actor, employeeId, "request.sent", {
      requestId,
      part: "attendance",
    })
    await tellNewRequest(tx, today, requestId)
    return requestId
  })
}

/** A correction that HR makes for someone else. It needs no more answers. */
export async function enterCorrection(
  context: Context,
  input: unknown
): Promise<string> {
  const { db, actor, today } = context
  return db.transaction(async (tx) => {
    const person = await openRecord(tx, context, ["attendance"])
    const requestId = await saveCorrection(
      tx,
      person,
      today,
      daysToEnter,
      input,
      enteredBy(actor)
    )
    await log(tx, actor, person.id, "request.entered", {
      requestId,
      part: "attendance",
    })
    await tellEntered(tx, today, actor, requestId)
    return requestId
  })
}

const teamCorrection = z.strictObject({
  codes: z.array(z.string()).min(1).max(1000),
  correction: newCorrection,
})

/**
 * The same correction for many people, such as when the device was off. It sends
 * no emails, because they would use up the free ones. The bell tells people.
 */
export async function enterTeamCorrection(
  db: Database,
  actor: Actor,
  today: string,
  input: unknown
): Promise<void> {
  requireHr(actor)
  const { codes, correction } = parseInput(teamCorrection, input)
  const { date } = correction
  if (date > today || lastDayOf(correction) !== date) {
    throw new Refusal("invalid", ["date"])
  }
  requireEnd(correction, today)

  await db.transaction(async (tx) => {
    // In the same order each time, so that two of these can't block each other.
    const people = await tx
      .select()
      .from(employees)
      .where(inArray(employees.code, codes))
      .orderBy(asc(employees.id))
      .for("update")
    if (people.length !== new Set(codes).size) {
      throw new Refusal("invalid", ["codes"])
    }
    if (people.some(({ id }) => id === actor.employeeId)) {
      throw new Refusal("not_allowed")
    }
    const { startsOn } = await getAttendanceSettings(tx)
    if (
      date < startsOn ||
      date < addDays(today, -daysToEnter) ||
      people.some(({ joiningDate }) => date < joiningDate)
    ) {
      throw new Refusal("invalid", ["date"])
    }
    const ids = people.map(({ id }) => id)
    if ((await peopleWaiting(tx, ids, date)).size > 0) {
      throw new Refusal("already_pending", ["codes"])
    }

    const saved = await tx
      .insert(requests)
      .values(
        ids.map((employeeId) => ({
          kind: "attendance_correction" as const,
          employeeId,
          before: {},
          after: {},
          ...enteredBy(actor),
        }))
      )
      .returning({ requestId: requests.id, employeeId: requests.employeeId })
    await tx.insert(attendanceCorrections).values(
      saved.map(({ requestId }) => ({
        requestId,
        ...correction,
        endsOn: date,
      }))
    )
    await tell(tx, today, inArray(users.employeeId, ids), {
      kind: "day_corrected",
      by: actor.userId,
      text: "corrected a day in your attendance",
      detail: `${correctionLabels[correction.kind]}, ${formatDate(date)}`,
      path: "/attendance",
    })
    await tx.insert(activityLog).values(
      saved.map(({ requestId, employeeId }) => ({
        actorId: actor.userId,
        action: "request.entered",
        employeeId,
        details: { requestId, part: "attendance" },
      }))
    )
  })
}

/** Checks a correction for a person whose record is locked, and saves it. */
async function saveCorrection(
  db: Database,
  person: typeof employees.$inferSelect,
  today: string,
  daysBack: number,
  input: unknown,
  answer?: ReturnType<typeof enteredBy>
): Promise<string> {
  const correction = parseInput(newCorrection, input)
  const { date, kind } = correction
  const endsOn = lastDayOf(correction)
  const { startsOn } = await getAttendanceSettings(db)
  const [, first] = [startsOn, person.joiningDate].sort()
  const last = kind === "times" ? today : addDays(today, daysToCorrect)
  if (date < addDays(today, -daysBack) || date < first || date > last) {
    throw new Refusal("invalid", ["date"])
  }
  if (endsOn > last) throw new Refusal("invalid", ["endsOn"])
  requireEnd(correction, today)
  const waiting = await waitingCorrections(db, person.id, date, endsOn)
  if (Object.keys(waiting).length > 0) {
    throw new Refusal("already_pending", ["date"])
  }

  const [{ id: requestId }] = await db
    .insert(requests)
    .values({
      kind: "attendance_correction",
      employeeId: person.id,
      before: {},
      after: {},
      ...answer,
    })
    .returning({ id: requests.id })
  await db
    .insert(attendanceCorrections)
    .values({ requestId, ...correction, endsOn })
  return requestId
}

export async function decideCorrection(
  db: Database,
  actor: Actor,
  requestId: string,
  decision: Decision,
  today: string
): Promise<void> {
  await db.transaction(async (tx) => {
    const [request] = await tx
      .select()
      .from(requests)
      .where(eq(requests.id, requestId))
      .for("update")
    if (request?.kind !== "attendance_correction") {
      throw new Refusal("not_found")
    }
    // Days are worked out from the approved requests, so nothing else changes.
    const [found] = await findCorrections(tx, today, eq(requests.id, requestId))
    await answerTeamRequest(tx, actor, found, "attendance", decision, today)
  })
}

/** Correction requests, with what is needed to choose who answers them. */
export async function findCorrections(
  db: Database,
  today: string,
  where: SQL | undefined,
  limit?: number
) {
  const approvers = approversOf(db, today)
  const query = db
    .select({
      id: requests.id,
      status: requests.status,
      code: employees.code,
      fullName: employees.fullName,
      sentAt: requests.createdAt,
      decidedAt: requests.decidedAt,
      correction: attendanceCorrections.kind,
      date: attendanceCorrections.date,
      endsOn: attendanceCorrections.endsOn,
      startedAt: attendanceCorrections.startedAt,
      endedAt: attendanceCorrections.endedAt,
      employeeId: requests.employeeId,
      managerApprovedBy: requests.managerApprovedBy,
      managerId: approvers.managerId,
      canManagerAnswer: approvers.canManagerAnswer,
    })
    .from(requests)
    .innerJoin(
      attendanceCorrections,
      eq(attendanceCorrections.requestId, requests.id)
    )
    .innerJoin(employees, eq(employees.id, requests.employeeId))
    .leftJoin(approvers, eq(approvers.employeeId, requests.employeeId))
    .where(where)
    .orderBy(desc(requests.createdAt))
    .$dynamic()
  const rows = await (limit ? query.limit(limit) : query)

  return rows.map((row) => {
    const summary: CorrectionSummary = {
      id: row.id,
      kind: "attendance_correction",
      status: row.status,
      employee: { code: row.code, fullName: row.fullName },
      sentAt: row.sentAt.toISOString(),
      decidedAt: row.decidedAt?.toISOString() ?? null,
      correction: row.correction,
      date: row.date,
      endsOn: row.endsOn,
      startedAt: row.startedAt?.slice(0, 5) ?? null,
      endedAt: row.endedAt?.slice(0, 5) ?? null,
      ...waitingState(
        row,
        addDays(officeToday(row.sentAt), daysToAnswer),
        today
      ),
    }
    return {
      summary,
      employeeId: row.employeeId,
      managerId: row.managerId,
      managerApprovedBy: row.managerApprovedBy,
      canManagerAnswer: row.canManagerAnswer,
    }
  })
}

export async function getCorrectionDetails(
  db: Database,
  actor: Actor,
  requestId: string,
  today: string
) {
  const [row] = await db
    .select()
    .from(requests)
    .innerJoin(
      attendanceCorrections,
      eq(attendanceCorrections.requestId, requests.id)
    )
    .innerJoin(employees, eq(employees.id, requests.employeeId))
    .where(eq(requests.id, requestId))
  if (!row) throw new Refusal("not_found")
  const { requests: request, attendance_corrections: correction } = row

  const isMine = request.employeeId === actor.employeeId
  const mayDecide = await canDecideForTeam(db, actor, request.employeeId, today)
  // Say "not found" so that nobody learns about other people's requests.
  if (!isMine && !mayDecide) throw new Refusal("not_found")

  const [found] = await findCorrections(db, today, eq(requests.id, requestId))
  const days = await findDays(
    db,
    [row.employees],
    await getAttendanceSettings(db),
    correction.date,
    correction.date,
    today
  )
  if (!isMine) {
    await db.insert(activityLog).values({
      actorId: actor.userId,
      action: "request.viewed",
      employeeId: request.employeeId,
      details: { requestId, part: "attendance" },
    })
  }
  return {
    ...found.summary,
    note: correction.note,
    day:
      correction.date === correction.endsOn
        ? (days.get(request.employeeId)?.at(0) ?? null)
        : null,
    isEntered: request.isEntered,
    reason: request.reason,
    decidedByUser: request.decidedBy,
    isMine,
    ...(await decisionDetails(db, actor, found, request, today)),
  }
}
