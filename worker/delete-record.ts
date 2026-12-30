import { and, eq, inArray, isNotNull, or, sql, type SQL } from "drizzle-orm"
import type { PgColumn } from "drizzle-orm/pg-core"

import {
  activityLog,
  consents,
  customValues,
  deviceNumbers,
  deviceUse,
  educationRecords,
  emails,
  emergencyContacts,
  employeePhotos,
  employeeDocuments,
  employees,
  employeeShifts,
  employmentTerms,
  equipmentHolders,
  files,
  hrNotes,
  jobHistory,
  leaveEntries,
  letters,
  memoCopies,
  memos,
  memoSteps,
  memoTemplateCopies,
  memoTemplateSteps,
  noticeReads,
  officeRequests,
  officialIds,
  personalContacts,
  personalDetails,
  previousEmployers,
  projectMembers,
  projects,
  punches,
  requests,
  signatures,
  signInTries,
  statusHistory,
  taskEvents,
  taskFollowers,
  tasks,
  taskViews,
  userRoles,
  users,
  templateTasks,
} from "../db/schema"
import type { Database } from "./database"
import { log, openRecord, type Context } from "./editing"
import { Refusal } from "./refusal"

/** Something happened to this person if any of these points to them. */
const history = [
  requests.employeeId,
  officeRequests.employeeId,
  punches.employeeId,
  consents.employeeId,
  hrNotes.employeeId,
  letters.employeeId,
  employeeDocuments.employeeId,
  equipmentHolders.employeeId,
  templateTasks.personId,
  tasks.assigneeId,
  taskFollowers.employeeId,
  projects.ownerId,
  projects.aboutId,
  projectMembers.employeeId,
  taskEvents.assigneeId,
  signatures.employeeId,
  memos.initiatorId,
  memoSteps.employeeId,
  memoCopies.employeeId,
  memoTemplateSteps.employeeId,
  memoTemplateCopies.employeeId,
  jobHistory.managerId,
]

/** What HR typed in, which goes with the record. */
export const details = [
  personalContacts,
  emergencyContacts,
  employeePhotos,
  jobHistory,
  statusHistory,
  employmentTerms,
  personalDetails,
  officialIds,
  educationRecords,
  previousEmployers,
  customValues,
  leaveEntries,
  employeeShifts,
  deviceUse,
  deviceNumbers,
]

/** Whether this is still only a form that someone filled in. */
export async function hasNoHistory(
  db: Database,
  employeeId: string
): Promise<boolean> {
  const exists = (column: PgColumn, where: SQL | undefined) =>
    sql`exists (select 1 from ${column.table} where ${where})`
  const severalOf = (column: PgColumn) =>
    sql`(select count(*) from ${column.table} where ${eq(column, employeeId)}) > 1`

  const [{ hasHistory }] = await db
    .select({
      hasHistory: sql<boolean>`${or(
        ...history.map((column) => exists(column, eq(column, employeeId))),
        // A later job or status, besides the one they started with.
        severalOf(jobHistory.employeeId),
        severalOf(statusHistory.employeeId),
        // A balance from HR. The tool also corrects days by itself.
        exists(
          activityLog.employeeId,
          and(
            eq(activityLog.employeeId, employeeId),
            eq(activityLog.action, "leave.corrected")
          )
        ),
        // A login that was used, or has a role.
        exists(
          users.employeeId,
          and(eq(users.employeeId, employeeId), isNotNull(users.authUserId))
        ),
        sql`exists (select 1 from ${users} inner join ${userRoles} on ${eq(userRoles.userId, users.id)} where ${eq(users.employeeId, employeeId)})`,
        ...[
          activityLog.actorId,
          tasks.givenBy,
          taskEvents.userId,
          files.addedBy,
        ].map(
          (column) =>
            sql`exists (select 1 from ${users} inner join ${column.table} on ${eq(column, users.id)} where ${eq(users.employeeId, employeeId)})`
        )
      )}`,
    })
    .from(employees)
    .where(eq(employees.id, employeeId))
  return !hasHistory
}

/** For a record that was added by mistake. The activity log keeps its ID. */
export async function deleteRecord(context: Context): Promise<void> {
  await context.db.transaction(async (tx) => {
    const { id, code } = await openRecord(tx, context, ["hrOnly"])
    if (!(await hasNoHistory(tx, id))) throw new Refusal("has_history")

    for (const table of details) {
      await tx.delete(table).where(eq(table.employeeId, id))
    }
    const logins = tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.employeeId, id))
    await tx.delete(emails).where(inArray(emails.userId, logins))
    await tx.delete(signInTries).where(inArray(signInTries.userId, logins))
    await tx.delete(noticeReads).where(inArray(noticeReads.userId, logins))
    await tx.delete(taskViews).where(inArray(taskViews.userId, logins))
    await tx.delete(users).where(eq(users.employeeId, id))
    await tx.delete(employees).where(eq(employees.id, id))
    await log(tx, context.actor, id, "employee.deleted", { field: code })
  })
}
