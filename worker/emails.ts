import { and, eq, exists, isNull, ne, notLike, or, type SQL } from "drizzle-orm"

import { emails, employees, requests, userRoles, users } from "../db/schema"
import type { Role } from "../shared/access"
import type { Actor } from "./actor"
import { approversOf } from "./approvers"
import { currentStatuses } from "./current"
import type { Database } from "./database"
import { userName } from "./user-name"

// Emails are saved together with what they are about, so none is lost or sent
// for something that failed. worker/email-sender.ts sends them. They never
// hold more than a name and the kind of request, because an email can be read
// on a locked phone or forwarded. The details are behind the link.

type Email = Pick<
  typeof emails.$inferInsert,
  "kind" | "subject" | "text" | "button" | "path"
>
type RequestKind = typeof requests.$inferSelect.kind

/** For everyone who matches, can sign in, and still works here. */
async function saveFor(
  db: Database,
  today: string,
  who: SQL | undefined,
  email: Email
): Promise<number> {
  const statuses = currentStatuses(db, today)
  const people = await db
    .select({ userId: users.id })
    .from(users)
    .leftJoin(statuses, eq(statuses.employeeId, users.employeeId))
    .where(
      and(
        who,
        isNull(users.disabledAt),
        or(isNull(statuses.status), ne(statuses.status, "left")),
        // Nobody reads the addresses of the made-up people.
        notLike(users.email, "%@example.com")
      )
    )
  if (people.length > 0) {
    await db
      .insert(emails)
      .values(people.map(({ userId }) => ({ userId, ...email })))
  }
  return people.length
}

export const hasRole = (db: Database, role: Role) =>
  exists(
    db
      .select({ id: userRoles.userId })
      .from(userRoles)
      .where(and(eq(userRoles.userId, users.id), eq(userRoles.role, role)))
  )

export async function emailInvitation(
  db: Database,
  today: string,
  employeeId: string
): Promise<void> {
  await saveFor(db, today, eq(users.employeeId, employeeId), {
    kind: "invitation",
    subject: "You can now sign in to Admin",
    text: "Your company gave you a login for Admin, where you can see your record and ask for leave. Start by choosing a password. You will get a code by email to confirm your address.",
    button: "Choose a password",
    path: "/set-password",
  })
}

const sentWords: Record<RequestKind, string> = {
  profile_change: "suggested a change to their record",
  leave: "asked for leave",
  attendance_correction: "asked to correct their attendance",
}

/** Tells whoever answers it: the same people as in worker/approvers.ts. */
export async function emailNewRequest(
  db: Database,
  today: string,
  requestId: string
): Promise<void> {
  const [request] = await db
    .select({
      kind: requests.kind,
      employeeId: requests.employeeId,
      name: employees.fullName,
    })
    .from(requests)
    .innerJoin(employees, eq(employees.id, requests.employeeId))
    .where(eq(requests.id, requestId))
  const { kind, employeeId, name } = request
  const email: Email = {
    kind: "request_sent",
    subject: `${name} is waiting for your answer`,
    text: `${name} ${sentWords[kind]}. Open the request to see the details and answer it.`,
    button: "Open the request",
    path: `/requests/${requestId}`,
  }

  if (kind !== "profile_change") {
    const approvers = approversOf(db, today)
    const [approver] = await db
      .select({
        managerId: approvers.managerId,
        canManagerAnswer: approvers.canManagerAnswer,
      })
      .from(approvers)
      .where(eq(approvers.employeeId, employeeId))
    if (approver?.managerId && approver.canManagerAnswer) {
      await saveFor(db, today, eq(users.employeeId, approver.managerId), email)
      return
    }
  }

  const isSomeoneElse = or(
    isNull(users.employeeId),
    ne(users.employeeId, employeeId)
  )
  const saved = await saveFor(
    db,
    today,
    and(isSomeoneElse, hasRole(db, "hr")),
    email
  )
  if (saved > 0) return

  // An admin answers only for people in HR.
  const [ownHrRole] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.employeeId, employeeId), hasRole(db, "hr")))
  if (ownHrRole) {
    await saveFor(db, today, and(isSomeoneElse, hasRole(db, "admin")), email)
  }
}

const requestWords: Record<RequestKind, string> = {
  profile_change: "suggested change",
  leave: "leave request",
  attendance_correction: "attendance request",
}

/** Tells the person who asked. The reason is only on the request itself. */
export async function emailAnswer(
  db: Database,
  today: string,
  actor: Actor,
  requestId: string
): Promise<void> {
  const [request] = await db
    .select({
      kind: requests.kind,
      employeeId: requests.employeeId,
      status: requests.status,
    })
    .from(requests)
    .where(eq(requests.id, requestId))
  const [answeredBy] = await db
    .select(userName(employees))
    .from(users)
    .leftJoin(employees, eq(employees.id, users.employeeId))
    .where(eq(users.id, actor.userId))
  const answer = request.status === "approved" ? "approved" : "refused"
  const words = requestWords[request.kind]

  await saveFor(db, today, eq(users.employeeId, request.employeeId), {
    kind: "request_answered",
    subject: `Your ${words} was ${answer}`,
    text: `${answeredBy.name} ${answer} your ${words}.`,
    button: "Open the request",
    path: `/requests/${requestId}`,
  })
}
