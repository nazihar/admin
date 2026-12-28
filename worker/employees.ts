import { asc, desc, eq, max, ne, sql } from "drizzle-orm"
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
  memos,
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
import { requireHr, requireHrOrAdmin, type Actor } from "./actor"
import { getAttendanceSetup } from "./attendance-settings"
import { getBackground, getConsents, getHrNotes } from "./background"
import { currentJobs, currentStatuses, managesSomeone } from "./current"
import { getCustomAnswers } from "./custom-fields"
import type { Database } from "./database"
import { hasNoHistory } from "./delete-record"
import { getHeldEquipment } from "./equipment"
import { isHrPerson, isInHr, worksForIt } from "./has-role"
import { explainRefusals, parseInput } from "./input"
import { getLetters } from "./letters"
import { getLists } from "./lists"
import { savedOfficialIds } from "./official-ids"
import { getDocuments } from "./documents"
import { Refusal } from "./refusal"
import { giveNewEmployeesLogins } from "./users"

/** Opening these on someone else's record is written to the activity log. */
const loggedSections = ["personalContact", "personal", "background"] as const

export async function getMe(
  db: Database,
  actor: Actor,
  today: string
): Promise<Me> {
  const [row] = await db
    .select({
      email: users.email,
      code: employees.code,
      fullName: employees.fullName,
      writesMemos: sql<boolean>`exists (
        select from ${memos} where ${memos.initiatorId} = ${employees.id}
      )`,
    })
    .from(users)
    .leftJoin(employees, eq(employees.id, users.employeeId))
    .where(eq(users.id, actor.userId))
  return {
    email: row.email,
    roles: actor.roles,
    isManager: await managesSomeone(db, actor.employeeId, today),
    handlesOffice: await worksForIt(db, actor, today),
    writesMemos: row.writesMemos,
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
      isInHr: sql<boolean>`${isHrPerson(db, employees.id)}`,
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

  return rows.map(({ summary, managerId, isInHr, status }) => {
    const relation = relationTo(actor, {
      employeeId: summary.id,
      managerId,
      isInHr,
    })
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
    isInHr: await isInHr(db, employee.id),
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

  if (may("officialIds")) {
    record.officialIds = await savedOfficialIds(db, employee.id)
  }

  if (may("background")) {
    record.background = await getBackground(db, employee.id)
  }
  if (may("consent")) record.consents = await getConsents(db, employee.id)
  if (may("documents")) {
    record.documents = await getDocuments(db, employee.id)
  }
  if (may("equipment")) {
    record.equipment = await getHeldEquipment(db, employee.id)
  }
  if (may("hrOnly")) {
    record.hrNotes = await getHrNotes(db, employee.id)
    record.letters = await getLetters(db, employee.id)
    record.attendanceSetup = await getAttendanceSetup(db, employee.id)
    record.canDelete = await hasNoHistory(db, employee.id)
  }

  const custom = await getCustomAnswers(db, employee.id, relation)
  if (custom) record.customFields = custom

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
  // An admin needs the lists to change the job of someone in HR.
  requireHrOrAdmin(actor)

  const [{ highest }] = await db
    .select({ highest: max(employees.number) })
    .from(employees)

  return {
    nextNumber: (highest ?? 0) + 1,
    ...(await getLists(db, actor)),
  }
}

export async function addEmployee(
  db: Database,
  actor: Actor,
  today: string,
  input: unknown
): Promise<{ code: string }> {
  requireHr(actor)

  const values = parseInput(newEmployee, input)

  return explainRefusals(
    db.transaction(async (tx) => {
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
      if (values.giveLogin) {
        const existing = await giveNewEmployeesLogins(tx, actor, today, [
          { employeeId, email: values.companyEmail },
        ])
        if (existing.size > 0) {
          throw new Refusal("login_exists", ["companyEmail"])
        }
      }
      return { code: employee.code }
    })
  )
}
