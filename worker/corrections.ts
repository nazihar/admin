import { and, between, desc, eq, type SQL } from "drizzle-orm"
import { z } from "zod"

import {
  activityLog,
  attendanceCorrections,
  employees,
  requests,
} from "../db/schema"
import { daysToCorrect } from "../shared/attendance"
import { addDays } from "../shared/leave-days"
import type { CorrectionSummary } from "../shared/requests"
import { officeToday } from "../shared/today"
import type { Actor } from "./actor"
import { approversOf, canDecideForTeam } from "./approvers"
import { findDays } from "./attendance"
import { getAttendanceSettings } from "./attendance-settings"
import type { Database } from "./database"
import { emailAnswer, emailNewRequest } from "./emails"
import { log } from "./editing"
import { parseInput } from "./input"
import { Refusal } from "./refusal"
import type { Decision } from "./requests"

/** HR steps in when the manager hasn't answered for this long. */
const daysToAnswer = 7

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const shared = {
  date: z.iso.date(),
  note: z.string().trim().min(1).max(500),
}
const newCorrection = z.discriminatedUnion("kind", [
  z
    .strictObject({
      kind: z.literal("times"),
      startedAt: clock,
      endedAt: clock,
      ...shared,
    })
    .refine(({ startedAt, endedAt }) => startedAt < endedAt, {
      path: ["endedAt"],
    }),
  z.strictObject({ kind: z.literal("home"), ...shared }),
])

/** Pending requests of one person for days between two dates, by date. */
export async function waitingCorrections(
  db: Database,
  employeeId: string,
  from: string,
  to: string
): Promise<Record<string, string>> {
  const rows = await db
    .select({ date: attendanceCorrections.date, id: requests.id })
    .from(requests)
    .innerJoin(
      attendanceCorrections,
      eq(attendanceCorrections.requestId, requests.id)
    )
    .where(
      and(
        eq(requests.employeeId, employeeId),
        eq(requests.status, "pending"),
        between(attendanceCorrections.date, from, to)
      )
    )
  return Object.fromEntries(rows.map(({ date, id }) => [date, id]))
}

export async function requestCorrection(
  db: Database,
  actor: Actor,
  today: string,
  input: unknown
): Promise<string> {
  const { employeeId } = actor
  if (employeeId === null) throw new Refusal("not_allowed")
  const correction = parseInput(newCorrection, input)
  const { date, kind } = correction

  return db.transaction(async (tx) => {
    // Locked, so that two requests for one day can't be sent at once.
    const [person] = await tx
      .select()
      .from(employees)
      .where(eq(employees.id, employeeId))
      .for("update")
    const { startsOn } = await getAttendanceSettings(tx)
    const [, first] = [startsOn, person.joiningDate].sort()
    const last = kind === "home" ? addDays(today, daysToCorrect) : today
    if (date < addDays(today, -daysToCorrect) || date < first || date > last) {
      throw new Refusal("invalid", ["date"])
    }
    const waiting = await waitingCorrections(tx, employeeId, date, date)
    if (waiting[date]) throw new Refusal("already_pending", ["date"])

    const [{ id: requestId }] = await tx
      .insert(requests)
      .values({
        kind: "attendance_correction",
        employeeId,
        before: {},
        after: {},
      })
      .returning({ id: requests.id })
    await tx.insert(attendanceCorrections).values({ requestId, ...correction })
    await log(tx, actor, employeeId, "request.sent", {
      requestId,
      part: "attendance",
    })
    await emailNewRequest(tx, today, requestId)
    return requestId
  })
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
    const { employeeId } = request
    if (!(await canDecideForTeam(tx, actor, employeeId, today))) {
      throw new Refusal("not_allowed")
    }
    if (request.status !== "pending") throw new Refusal("already_decided")
    const reason = decision.approve ? null : decision.reason.trim()
    if (reason === "") throw new Refusal("reason_needed")

    // Days are worked out from the approved requests, so nothing else changes.
    await tx
      .update(requests)
      .set({
        status: decision.approve ? "approved" : "refused",
        decidedBy: actor.userId,
        decidedAt: new Date(),
        reason,
      })
      .where(eq(requests.id, requestId))
    await log(
      tx,
      actor,
      employeeId,
      decision.approve ? "request.approved" : "request.refused",
      { requestId, part: "attendance" }
    )
    await emailAnswer(tx, today, actor, requestId)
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

  return rows.map(({ managerId, canManagerAnswer, ...row }) => {
    const summary: CorrectionSummary = {
      id: row.id,
      kind: "attendance_correction",
      status: row.status,
      employee: { code: row.code, fullName: row.fullName },
      sentAt: row.sentAt.toISOString(),
      decidedAt: row.decidedAt?.toISOString() ?? null,
      correction: row.correction,
      date: row.date,
    }
    const dueOn = addDays(officeToday(row.sentAt), daysToAnswer)
    return {
      summary,
      managerId,
      /** HR answers when the manager can't, or didn't in time. */
      needsHr: !canManagerAnswer || dueOn <= today,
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

  const [{ summary }] = await findCorrections(
    db,
    today,
    eq(requests.id, requestId)
  )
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
    ...summary,
    startedAt: correction.startedAt?.slice(0, 5) ?? null,
    endedAt: correction.endedAt?.slice(0, 5) ?? null,
    note: correction.note,
    day: days.get(request.employeeId)?.at(0) ?? null,
    reason: request.reason,
    decidedByUser: request.decidedBy,
    isMine,
    canDecide: request.status === "pending" && mayDecide,
  }
}
