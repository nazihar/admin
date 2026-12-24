import { asc, desc, eq, max, ne } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import {
  activityLog,
  departments,
  designations,
  emergencyContacts,
  employees,
  employmentTerms,
  jobHistory,
  locations,
  personalContacts,
  personalDetails,
  statusHistory,
  users,
} from "../db/schema"
import {
  canView,
  relationTo,
  visibleFields,
  type Section,
} from "../shared/access"
import {
  newEmployee,
  type EmployeeRecord,
  type EmployeeSummary,
  type JobEntry,
  type Me,
  type NewEmployeeOptions,
  type StatusEntry,
} from "../shared/employees"
import type { Actor } from "./actor"
import { currentJobs, currentStatuses } from "./current"
import type { Database } from "./database"
import { Refusal } from "./refusal"

/** Opening these on someone else's record is written to the activity log. */
const loggedSections = ["personalContact", "personal"] as const

const requireHr = (actor: Actor) => {
  if (!actor.roles.includes("hr")) throw new Refusal("not_allowed")
}

export async function getMe(db: Database, actor: Actor): Promise<Me> {
  const [row] = await db
    .select({
      email: users.email,
      code: employees.code,
      fullName: employees.fullName,
    })
    .from(users)
    .leftJoin(employees, eq(employees.id, users.employeeId))
    .where(eq(users.id, actor.userId))
  return {
    email: row.email,
    roles: actor.roles,
    employee:
      row.code !== null && row.fullName !== null
        ? { code: row.code, fullName: row.fullName }
        : null,
  }
}

/** Everyone in the office. Only HR also gets the people who have left. */
export async function listEmployees(
  db: Database,
  actor: Actor,
  today: string
): Promise<EmployeeSummary[]> {
  const jobs = currentJobs(db, today)
  const statuses = currentStatuses(db, today)
  const rows = await db
    .select({
      summary: {
        id: employees.id,
        code: employees.code,
        fullName: employees.fullName,
        companyEmail: employees.companyEmail,
        workPhone: employees.workPhone,
        department: departments.name,
        designation: designations.name,
        location: locations.name,
      },
      managerId: jobs.managerId,
      status: statuses.status,
    })
    .from(employees)
    .leftJoin(jobs, eq(jobs.employeeId, employees.id))
    .leftJoin(statuses, eq(statuses.employeeId, employees.id))
    .leftJoin(departments, eq(departments.id, jobs.departmentId))
    .leftJoin(designations, eq(designations.id, jobs.designationId))
    .leftJoin(locations, eq(locations.id, jobs.locationId))
    .where(actor.roles.includes("hr") ? undefined : ne(statuses.status, "left"))
    .orderBy(asc(employees.number))

  return rows.map(({ summary, managerId, status }) => {
    const relation = relationTo(actor, { employeeId: summary.id, managerId })
    return status && canView(relation, "employmentDates")
      ? { ...summary, status }
      : summary
  })
}

export async function getEmployee(
  db: Database,
  actor: Actor,
  code: string,
  today: string
): Promise<EmployeeRecord> {
  const jobs = currentJobs(db, today)
  const statuses = currentStatuses(db, today)
  const [row] = await db
    .select({
      employee: employees,
      managerId: jobs.managerId,
      jobId: jobs.id,
      statusId: statuses.id,
      status: statuses.status,
    })
    .from(employees)
    .leftJoin(jobs, eq(jobs.employeeId, employees.id))
    .leftJoin(statuses, eq(statuses.employeeId, employees.id))
    .where(eq(employees.code, code))
  if (!row) throw new Refusal("not_found")

  const { employee } = row
  const relation = relationTo(actor, {
    employeeId: employee.id,
    managerId: row.managerId,
  })
  if (row.status === "left" && relation !== "hr") throw new Refusal("not_found")

  const may = (section: Section) => canView(relation, section)
  // Only HR sees planned changes, so nobody reads about one before being told.
  const mayShow = (entry: { id: string; effectiveFrom: string }) =>
    relation === "hr" ||
    entry.effectiveFrom <= today ||
    entry.id === row.jobId ||
    entry.id === row.statusId

  const manager = alias(employees, "manager")
  const jobRows = await db
    .select({
      id: jobHistory.id,
      effectiveFrom: jobHistory.effectiveFrom,
      department: departments.name,
      designation: designations.name,
      employmentType: jobHistory.employmentType,
      location: locations.name,
      manager: { code: manager.code, fullName: manager.fullName },
    })
    .from(jobHistory)
    .innerJoin(departments, eq(departments.id, jobHistory.departmentId))
    .innerJoin(designations, eq(designations.id, jobHistory.designationId))
    .leftJoin(locations, eq(locations.id, jobHistory.locationId))
    .leftJoin(manager, eq(manager.id, jobHistory.managerId))
    .where(eq(jobHistory.employeeId, employee.id))
    .orderBy(desc(jobHistory.effectiveFrom))
  const showJob = ({ id: _id, ...entry }: (typeof jobRows)[number]) =>
    visibleFields(relation, "job", entry) as JobEntry
  const currentJob = jobRows.find(({ id }) => id === row.jobId)

  const record: EmployeeRecord = {
    id: employee.id,
    relation,
    identity: {
      code: employee.code,
      fullName: employee.fullName,
      nameBangla: employee.nameBangla,
    },
    workContact: {
      companyEmail: employee.companyEmail,
      workPhone: employee.workPhone,
    },
    job: {
      joiningDate: employee.joiningDate,
      current: currentJob ? showJob(currentJob) : null,
    },
  }
  if (relation !== "other") {
    record.job.history = jobRows.filter(mayShow).map(showJob)
  }

  if (may("employmentDates")) {
    const statusRows = await db
      .select({
        id: statusHistory.id,
        effectiveFrom: statusHistory.effectiveFrom,
        status: statusHistory.status,
        leavingReason: statusHistory.leavingReason,
      })
      .from(statusHistory)
      .where(eq(statusHistory.employeeId, employee.id))
      .orderBy(desc(statusHistory.effectiveFrom))
    const showStatus = ({ id: _id, ...entry }: (typeof statusRows)[number]) =>
      visibleFields(relation, "employmentDates", entry) as StatusEntry
    const currentStatus = statusRows.find(({ id }) => id === row.statusId)
    const [terms] = await db
      .select()
      .from(employmentTerms)
      .where(eq(employmentTerms.employeeId, employee.id))

    record.employmentDates = {
      current: currentStatus ? showStatus(currentStatus) : null,
      history: statusRows.filter(mayShow).map(showStatus),
      probationEnd: terms?.probationEnd ?? null,
      confirmationDate: terms?.confirmationDate ?? null,
      contractEnd: terms?.contractEnd ?? null,
      noticePeriodDays: terms?.noticePeriodDays ?? null,
    }
  }

  if (may("personalContact")) {
    const [contact] = await db
      .select({
        primaryMobile: personalContacts.primaryMobile,
        secondMobile: personalContacts.secondMobile,
        personalEmail: personalContacts.personalEmail,
        presentAddress: personalContacts.presentAddress,
        permanentAddress: personalContacts.permanentAddress,
      })
      .from(personalContacts)
      .where(eq(personalContacts.employeeId, employee.id))
    if (contact) record.personalContact = contact
  }

  if (may("emergencyContacts")) {
    record.emergencyContacts = await db
      .select({
        name: emergencyContacts.name,
        relationship: emergencyContacts.relationship,
        phone: emergencyContacts.phone,
      })
      .from(emergencyContacts)
      .where(eq(emergencyContacts.employeeId, employee.id))
      .orderBy(asc(emergencyContacts.position))
  }

  if (may("personal")) {
    const [details] = await db
      .select({
        dateOfBirth: personalDetails.dateOfBirth,
        gender: personalDetails.gender,
        maritalStatus: personalDetails.maritalStatus,
        spouseName: personalDetails.spouseName,
        fatherName: personalDetails.fatherName,
        motherName: personalDetails.motherName,
        bloodGroup: personalDetails.bloodGroup,
        religion: personalDetails.religion,
      })
      .from(personalDetails)
      .where(eq(personalDetails.employeeId, employee.id))
    record.personal = details ?? {
      dateOfBirth: null,
      gender: null,
      maritalStatus: null,
      spouseName: null,
      fatherName: null,
      motherName: null,
      bloodGroup: null,
      religion: null,
    }
  }

  const opened = loggedSections.filter((section) => record[section])
  if (relation !== "self" && opened.length > 0) {
    await db.insert(activityLog).values({
      actorId: actor.userId,
      action: "employee.viewed",
      employeeId: employee.id,
      details: { sections: opened },
    })
  }
  return record
}

export async function getNewEmployeeOptions(
  db: Database,
  actor: Actor
): Promise<NewEmployeeOptions> {
  requireHr(actor)

  const choices = (
    table: typeof departments | typeof designations | typeof locations
  ) =>
    db
      .select({ id: table.id, name: table.name })
      .from(table)
      .where(eq(table.active, true))
      .orderBy(asc(table.name))
  const [{ highest }] = await db
    .select({ highest: max(employees.number) })
    .from(employees)

  return {
    nextNumber: (highest ?? 0) + 1,
    departments: await choices(departments),
    designations: await choices(designations),
    locations: await choices(locations),
  }
}

export async function addEmployee(
  db: Database,
  actor: Actor,
  input: unknown
): Promise<{ code: string }> {
  requireHr(actor)

  const parsed = newEmployee.safeParse(input)
  if (!parsed.success) {
    throw new Refusal("invalid", [
      ...new Set(parsed.error.issues.map((issue) => String(issue.path[0]))),
    ])
  }
  const values = parsed.data

  try {
    return await db.transaction(async (tx) => {
      const [employee] = await tx
        .insert(employees)
        .values({
          number: values.number,
          fullName: values.fullName,
          nameBangla: values.nameBangla,
          companyEmail: values.companyEmail,
          joiningDate: values.joiningDate,
        })
        .returning({ id: employees.id, code: employees.code })
      const employeeId = employee.id

      await tx
        .insert(personalContacts)
        .values({ employeeId, primaryMobile: values.primaryMobile })
      await tx.insert(jobHistory).values({
        employeeId,
        effectiveFrom: values.joiningDate,
        departmentId: values.departmentId,
        designationId: values.designationId,
        employmentType: values.employmentType,
        managerId: values.managerId,
        locationId: values.locationId,
      })
      await tx.insert(statusHistory).values({
        employeeId,
        effectiveFrom: values.joiningDate,
        status: values.status,
      })
      await tx.insert(activityLog).values({
        actorId: actor.userId,
        action: "employee.added",
        employeeId,
      })
      return { code: employee.code }
    })
  } catch (error) {
    throw explain(error) ?? error
  }
}

const refusalsByConstraint: Record<string, () => Refusal> = {
  employees_number_unique: () => new Refusal("number_taken", ["number"]),
  employees_company_email_key: () =>
    new Refusal("email_taken", ["companyEmail"]),
  job_history_department_id_departments_id_fk: () =>
    new Refusal("invalid", ["departmentId"]),
  job_history_designation_id_designations_id_fk: () =>
    new Refusal("invalid", ["designationId"]),
  job_history_location_id_locations_id_fk: () =>
    new Refusal("invalid", ["locationId"]),
  job_history_manager_id_employees_id_fk: () =>
    new Refusal("invalid", ["managerId"]),
}

/** Turns a broken database rule into a refusal the person can act on. */
function explain(error: unknown): Refusal | undefined {
  const cause = error instanceof Error ? error.cause : undefined
  const constraint = (cause as { constraint?: string } | undefined)?.constraint
  return constraint ? refusalsByConstraint[constraint]?.() : undefined
}
