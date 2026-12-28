import { and, asc, eq, gt, isNull, notExists } from "drizzle-orm"

import {
  activityLog,
  deviceUse,
  emergencyContacts,
  employees,
  employmentTerms,
  jobHistory,
  personalContacts,
  personalDetails,
  statusHistory,
  userRoles,
  users,
} from "../db/schema"
import {
  canEdit,
  relationTo,
  type Relation,
  type Section,
} from "../shared/access"
import {
  editableParts,
  emergencyContactList,
  jobChange,
  sectionsOfPart,
  statusChange,
  type EditablePart,
} from "../shared/editing"
import type { Actor } from "./actor"
import { currentJobs } from "./current"
import type { Database } from "./database"
import { emailInvitations } from "./emails"
import { isInHr } from "./has-role"
import { explainRefusals, parseInput } from "./input"
import { adjustForJoiningDate } from "./leave-entries"
import { tellRecordChanged, tellStartedJobs } from "./record-news"
import { Refusal } from "./refusal"

type Values = Record<string, unknown>
type Employee = typeof employees.$inferSelect
export type Context = {
  db: Database
  actor: Actor
  code: string
  today: string
}

/**
 * Finds the record and locks it, so that two people saving at once take turns.
 * Refuses unless this person may change every section involved,
 * or see them when "allows" is canView.
 */
export async function openRecord(
  tx: Database,
  { actor, code, today }: Context,
  sections: readonly Section[],
  allows: (relation: Relation, section: Section) => boolean = canEdit
): Promise<Employee> {
  const [employee] = await tx
    .select()
    .from(employees)
    .where(eq(employees.code, code))
    .for("update")
  if (!employee) throw new Refusal("not_found")

  const jobs = currentJobs(tx, today)
  const [job] = await tx
    .select({ managerId: jobs.managerId })
    .from(jobs)
    .where(eq(jobs.employeeId, employee.id))
  const relation = relationTo(actor, {
    employeeId: employee.id,
    managerId: job?.managerId ?? null,
    isInHr: await isInHr(tx, employee.id),
  })
  if (!sections.every((section) => allows(relation, section))) {
    throw new Refusal("not_allowed")
  }
  return employee
}

export function log(
  tx: Database,
  actor: Actor,
  employeeId: string,
  action: string,
  details: Values
) {
  return tx
    .insert(activityLog)
    .values({ actorId: actor.userId, action, employeeId, details })
}

/** Saves the changed fields of one part and returns the record's code. */
export async function editPart(
  context: Context,
  part: string,
  input: unknown
): Promise<{ code: string }> {
  if (!Object.hasOwn(editableParts, part)) throw new Refusal("not_found")
  const known = part as EditablePart

  return explainRefusals(
    context.db.transaction(async (tx) => {
      const employee = await openRecord(tx, context, sectionsOfPart[known])
      const values: Values = parseInput<Values>(editableParts[known], input)
      const existing = await valuesOf(tx, known, employee)
      const fields = Object.keys(values).filter(
        (field) =>
          values[field] !== undefined &&
          values[field] !== (existing[field] ?? null)
      )
      if (fields.length === 0) return { code: employee.code }

      const changes = Object.fromEntries(
        fields.map((field) => [field, values[field]])
      )
      if (typeof changes.joiningDate === "string") {
        await moveJoiningDate(tx, employee, changes.joiningDate)
        await adjustForJoiningDate(
          tx,
          employee,
          changes.joiningDate,
          context.actor.userId
        )
      }
      await save(tx, known, employee.id, changes, context.today)
      await log(tx, context.actor, employee.id, "employee.edited", {
        part,
        fields,
      })
      await tellRecordChanged(tx, context, employee.id, part)

      const [saved] = await tx
        .select({ code: employees.code })
        .from(employees)
        .where(eq(employees.id, employee.id))
      return saved
    })
  )
}

async function valuesOf(
  tx: Database,
  part: EditablePart,
  employee: Employee
): Promise<Values> {
  if (part === "work") return employee
  const table = {
    personalContact: personalContacts,
    personal: personalDetails,
    employmentDates: employmentTerms,
  }[part]
  const [row] = await tx
    .select()
    .from(table)
    .where(eq(table.employeeId, employee.id))
  return row ?? {}
}

/**
 * An invitation follows a corrected company email. A login that is in use, has
 * a role, or was moved by an admin stays with its address, so HR can't take
 * over someone's login.
 */
async function correctUnusedLogin(
  tx: Database,
  employeeId: string,
  email: string,
  today: string
) {
  const corrected = await tx
    .update(users)
    .set({ email })
    .where(
      and(
        eq(users.employeeId, employeeId),
        isNull(users.authUserId),
        notExists(
          tx.select().from(userRoles).where(eq(userRoles.userId, users.id))
        ),
        notExists(
          tx
            .select()
            .from(activityLog)
            .where(
              and(
                eq(activityLog.employeeId, users.employeeId),
                eq(activityLog.action, "user.email_changed")
              )
            )
        )
      )
    )
    .returning({ id: users.id })
  if (corrected.length > 0) await emailInvitations(tx, today, [employeeId])
}

async function save(
  tx: Database,
  part: EditablePart,
  employeeId: string,
  fields: Values,
  today: string
) {
  const changes = { ...fields, updatedAt: new Date() }

  if (part === "work") {
    await tx.update(employees).set(changes).where(eq(employees.id, employeeId))
    if (typeof fields.companyEmail === "string") {
      await correctUnusedLogin(tx, employeeId, fields.companyEmail, today)
    }
  } else if (part === "personalContact") {
    // This row is created with the employee, because a mobile is required.
    await tx
      .update(personalContacts)
      .set(changes)
      .where(eq(personalContacts.employeeId, employeeId))
  } else {
    const table = part === "personal" ? personalDetails : employmentTerms
    await tx
      .insert(table)
      .values({ employeeId, ...changes })
      .onConflictDoUpdate({ target: table.employeeId, set: changes })
  }
}

/** The first job and status start on the joining date, so they move with it. */
async function moveJoiningDate(
  tx: Database,
  employee: Employee,
  joiningDate: string
) {
  for (const table of [jobHistory, statusHistory]) {
    const [first, second] = await tx
      .select({ id: table.id, effectiveFrom: table.effectiveFrom })
      .from(table)
      .where(eq(table.employeeId, employee.id))
      .orderBy(asc(table.effectiveFrom))
      .limit(2)
    if (second && second.effectiveFrom <= joiningDate) {
      throw new Refusal("date_conflict", ["joiningDate"])
    }
    if (first) {
      await tx
        .update(table)
        .set({ effectiveFrom: joiningDate })
        .where(eq(table.id, first.id))
    }
  }

  // Someone who never used the attendance device shouldn't be absent on the
  // days that come before.
  const [firstUse] = await tx
    .select({ effectiveFrom: deviceUse.effectiveFrom })
    .from(deviceUse)
    .where(eq(deviceUse.employeeId, employee.id))
    .orderBy(asc(deviceUse.effectiveFrom))
    .limit(1)
  if (
    firstUse?.effectiveFrom === employee.joiningDate &&
    joiningDate < employee.joiningDate
  ) {
    await tx
      .update(deviceUse)
      .set({ effectiveFrom: joiningDate })
      .where(
        and(
          eq(deviceUse.employeeId, employee.id),
          eq(deviceUse.effectiveFrom, firstUse.effectiveFrom)
        )
      )
  }
}

export async function saveEmergencyContacts(
  context: Context,
  input: unknown
): Promise<void> {
  await context.db.transaction(async (tx) => {
    const employee = await openRecord(tx, context, ["emergencyContacts"])
    const contacts = parseInput(emergencyContactList, input)

    await tx
      .delete(emergencyContacts)
      .where(eq(emergencyContacts.employeeId, employee.id))
    if (contacts.length > 0) {
      await tx.insert(emergencyContacts).values(
        contacts.map((contact, index) => ({
          ...contact,
          employeeId: employee.id,
          position: index + 1,
        }))
      )
    }
    await log(tx, context.actor, employee.id, "employee.edited", {
      part: "emergencyContacts",
      count: contacts.length,
    })
    await tellRecordChanged(tx, context, employee.id, "emergencyContacts")
  })
}

/** Adds a dated entry. An entry with the same date is corrected instead. */
export async function changeJob(
  context: Context,
  input: unknown
): Promise<void> {
  await explainRefusals(
    context.db.transaction(async (tx) => {
      const employee = await openRecord(tx, context, ["job"])
      const change = parseInput(jobChange, input)
      requireAfterJoining(employee, change.effectiveFrom)

      await tx
        .insert(jobHistory)
        .values({ ...change, employeeId: employee.id })
        .onConflictDoUpdate({
          target: [jobHistory.employeeId, jobHistory.effectiveFrom],
          set: change,
        })
      await log(tx, context.actor, employee.id, "job.changed", {
        effectiveFrom: change.effectiveFrom,
      })
      const jobs = currentJobs(tx, context.today)
      const [job] = await tx
        .select({ effectiveFrom: jobs.effectiveFrom })
        .from(jobs)
        .where(eq(jobs.employeeId, employee.id))
      // One that starts later is told on its day, and an old one never.
      if (
        change.effectiveFrom <= context.today &&
        change.effectiveFrom === job.effectiveFrom
      ) {
        await tellStartedJobs(
          tx,
          context.today,
          change.effectiveFrom,
          eq(jobHistory.employeeId, employee.id)
        )
      }
    })
  )
}

export async function changeStatus(
  context: Context,
  input: unknown
): Promise<void> {
  await context.db.transaction(async (tx) => {
    const employee = await openRecord(tx, context, ["employmentDates"])
    const change = parseInput(statusChange, input)
    requireAfterJoining(employee, change.effectiveFrom)

    await tx
      .insert(statusHistory)
      .values({ ...change, employeeId: employee.id })
      .onConflictDoUpdate({
        target: [statusHistory.employeeId, statusHistory.effectiveFrom],
        set: change,
      })
    await log(tx, context.actor, employee.id, "status.changed", {
      effectiveFrom: change.effectiveFrom,
      status: change.status,
    })
  })
}

function requireAfterJoining(employee: Employee, date: string) {
  if (date < employee.joiningDate) {
    throw new Refusal("date_conflict", ["effectiveFrom"])
  }
}

/** Only a change that hasn't started can be cancelled. The rest is history. */
export async function cancelPlannedChange(
  context: Context,
  kind: "job" | "status",
  date: string
): Promise<void> {
  const table = kind === "job" ? jobHistory : statusHistory
  await context.db.transaction(async (tx) => {
    const employee = await openRecord(tx, context, [
      kind === "job" ? "job" : "employmentDates",
    ])
    // The entry from the joining date always stays.
    if (date <= context.today || date <= employee.joiningDate) {
      throw new Refusal("not_allowed")
    }

    const removed = await tx
      .delete(table)
      .where(
        and(
          eq(table.employeeId, employee.id),
          eq(table.effectiveFrom, date),
          gt(table.effectiveFrom, context.today)
        )
      )
      .returning({ id: table.id })
    if (removed.length === 0) throw new Refusal("not_found")
    await log(tx, context.actor, employee.id, `${kind}.change_cancelled`, {
      effectiveFrom: date,
    })
  })
}
