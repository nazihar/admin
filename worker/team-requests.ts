import { eq } from "drizzle-orm"

import { requests } from "../db/schema"
import { managerDueOn } from "../shared/leave-days"
import type { RequestStatus, TeamRequest } from "../shared/requests"
import { officeToday } from "../shared/today"
import type { Actor } from "./actor"
import { canDecideForTeam, hasOtherHr, standsInForHr } from "./approvers"
import type { Database } from "./database"
import { log } from "./editing"
import { emailAnswer, emailHrAfterManager } from "./emails"
import { isInHr } from "./has-role"
import { Refusal } from "./refusal"
import { canDecideAsHr, type Decision } from "./requests"
import { nameOfUser } from "./user-name"

// Leave and attendance requests need two approvals: the person's own manager
// first, and then HR. HR alone is enough when the manager can't answer, or
// didn't in time. Nobody gives both, unless there is no one else in HR. For
// people in HR their manager's approval is enough, and an admin steps in when
// the manager can't answer or didn't in time. An admin also answers for HR
// while everyone in HR is on leave.

/** Whose answer a request waits for, and until when. */
export function waitingState(
  request: {
    status: RequestStatus
    sentAt: Date
    managerApprovedBy: string | null
    canManagerAnswer: boolean | null
  },
  /** The last day to have both answers. */
  dueOn: string,
  today: string
): Pick<TeamRequest, "waitingFor" | "dueOn"> {
  const managersDay = managerDueOn(officeToday(request.sentAt), dueOn)
  const needsHr =
    request.managerApprovedBy !== null ||
    !request.canManagerAnswer ||
    managersDay <= today
  return {
    waitingFor:
      request.status !== "pending" ? null : needsHr ? "hr" : "manager",
    dueOn: needsHr ? dueOn : managersDay,
  }
}

/** What a request that HR writes down for someone else is saved with. */
export const enteredBy = (actor: Actor) => ({
  status: "approved" as const,
  isEntered: true,
  decidedBy: actor.userId,
  decidedAt: new Date(),
})

type Waiting = {
  summary: Pick<TeamRequest, "id" | "status" | "waitingFor">
  employeeId: string
  managerId: string | null
  managerApprovedBy: string | null
  canManagerAnswer: boolean | null
}

/** Which of the two answers this person can give now, if any. */
export async function answersAs(
  db: Database,
  actor: Actor,
  { summary, employeeId, managerId, managerApprovedBy }: Waiting,
  /** Whether they may give HR's answer, which a list asks for everyone at once. */
  decidesAsHr: boolean,
  today: string
): Promise<"manager" | "hr" | null> {
  if (!summary.waitingFor || actor.employeeId === employeeId) return null
  const isManager = actor.employeeId !== null && managerId === actor.employeeId
  if (isManager && !managerApprovedBy) return "manager"
  if (!decidesAsHr || summary.waitingFor !== "hr") return null
  return managerApprovedBy !== actor.userId ||
    !(await hasOtherHr(db, employeeId, actor.userId, today))
    ? "hr"
    : null
}

/** What this person can do with the request, and what comes after it. */
export async function turnOf(
  db: Database,
  actor: Actor,
  request: Waiting,
  today: string
) {
  const decidesAsHr =
    (await canDecideAsHr(db, actor, request.employeeId)) ||
    (await standsInForHr(db, actor, today))
  const answer = await answersAs(db, actor, request, decidesAsHr, today)
  const goesToHr =
    answer === "manager" &&
    !(await isInHr(db, request.employeeId)) &&
    (!decidesAsHr ||
      (await hasOtherHr(db, request.employeeId, actor.userId, today)))
  return { answer, goesToHr }
}

/**
 * Saves one answer, on a request that the caller has locked. Returns whether
 * the request is now approved, and not only by the manager.
 */
export async function answerTeamRequest(
  db: Database,
  actor: Actor,
  request: Waiting,
  part: "leave" | "attendance",
  decision: Decision,
  today: string,
  checkBeforeApproving?: () => Promise<void>
): Promise<boolean> {
  const { summary, employeeId, managerApprovedBy } = request
  const requestId = summary.id
  if (!(await canDecideForTeam(db, actor, employeeId, today))) {
    throw new Refusal("not_allowed")
  }
  if (summary.status !== "pending") throw new Refusal("already_decided")
  const reason = decision.approve ? null : decision.reason.trim()
  if (reason === "") throw new Refusal("reason_needed")
  const { answer, goesToHr } = await turnOf(db, actor, request, today)
  if (!answer) {
    throw new Refusal(managerApprovedBy ? "already_decided" : "not_allowed")
  }

  if (decision.approve) await checkBeforeApproving?.()
  if (decision.approve && answer === "manager") {
    await db
      .update(requests)
      .set({ managerApprovedBy: actor.userId, managerApprovedAt: new Date() })
      .where(eq(requests.id, requestId))
    if (goesToHr) {
      await log(db, actor, employeeId, "request.manager_approved", {
        requestId,
        part,
      })
      await emailHrAfterManager(db, today, actor, requestId)
      return false
    }
  }

  await db
    .update(requests)
    .set({
      status: decision.approve ? "approved" : "refused",
      decidedBy: actor.userId,
      decidedAt: new Date(),
      reason,
    })
    .where(eq(requests.id, requestId))
  await log(
    db,
    actor,
    employeeId,
    decision.approve ? "request.approved" : "request.refused",
    { requestId, part }
  )
  await emailAnswer(db, today, actor, requestId)
  return decision.approve
}

/** What the page of a request says about both answers. */
export async function decisionDetails(
  db: Database,
  actor: Actor,
  request: Waiting,
  {
    managerApprovedBy: by,
    managerApprovedAt: at,
  }: typeof requests.$inferSelect,
  today: string
) {
  const { answer, goesToHr } = await turnOf(db, actor, request, today)
  return {
    canDecide: answer !== null,
    // Before the manager answered, they can still do it if they are there.
    nobodyCanAnswer:
      request.summary.waitingFor === "hr" &&
      answer === null &&
      (by !== null || !request.canManagerAnswer) &&
      !(await hasOtherHr(db, request.employeeId, null, today)),
    goesToHr,
    managerApproval:
      by && at ? { by: await nameOfUser(db, by), at: at.toISOString() } : null,
  }
}
