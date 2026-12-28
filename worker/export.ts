import { asc, eq, ne } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { z } from "zod"

import {
  activityLog,
  customFields,
  customValues,
  departments,
  designations,
  emergencyContacts,
  employees,
  locations,
  personalContacts,
  personalDetails,
} from "../db/schema"
import { exportExtras, type ExportedPerson } from "../shared/export"
import { requireHr, type Actor } from "./actor"
import { currentJobs, currentStatuses } from "./current"
import type { Database } from "./database"
import { hasRole } from "./has-role"
import { parseInput } from "./input"
import { tell } from "./news"

const exportInput = z.strictObject({
  include: z.array(z.enum(exportExtras)).max(exportExtras.length),
})

/** Official IDs are never part of an export. Every export is logged. */
export async function exportEmployees(
  db: Database,
  actor: Actor,
  today: string,
  input: unknown
): Promise<ExportedPerson[]> {
  requireHr(actor)
  const include = new Set(parseInput(exportInput, input).include)

  const jobs = currentJobs(db, today)
  const statuses = currentStatuses(db, today)
  const manager = alias(employees, "manager")
  const rows = await db
    .select({
      id: employees.id,
      work: {
        code: employees.code,
        fullName: employees.fullName,
        nameBangla: employees.nameBangla,
        companyEmail: employees.companyEmail,
        workPhone: employees.workPhone,
        joiningDate: employees.joiningDate,
        department: departments.name,
        designation: designations.name,
        location: locations.name,
        employmentType: jobs.employmentType,
        status: statuses.status,
        managerCode: manager.code,
        managerName: manager.fullName,
      },
    })
    .from(employees)
    .leftJoin(jobs, eq(jobs.employeeId, employees.id))
    .leftJoin(statuses, eq(statuses.employeeId, employees.id))
    .leftJoin(departments, eq(departments.id, jobs.departmentId))
    .leftJoin(designations, eq(designations.id, jobs.designationId))
    .leftJoin(locations, eq(locations.id, jobs.locationId))
    .leftJoin(manager, eq(manager.id, jobs.managerId))
    .where(include.has("left") ? undefined : ne(statuses.status, "left"))
    .orderBy(asc(employees.number))

  // Private parts are read only when HR asked for them.
  const contacts = include.has("personalContact")
    ? byEmployee(await db.select().from(personalContacts))
    : null
  const details =
    include.has("personal") || include.has("religion")
      ? byEmployee(await db.select().from(personalDetails))
      : null
  const emergency = include.has("emergencyContacts")
    ? await db
        .select()
        .from(emergencyContacts)
        .orderBy(asc(emergencyContacts.position))
    : null

  const custom = include.has("customFields")
    ? {
        fields: await db
          .select({ id: customFields.id, name: customFields.name })
          .from(customFields)
          .where(eq(customFields.active, true))
          .orderBy(asc(customFields.createdAt)),
        values: new Map(
          (await db.select().from(customValues)).map(
            ({ employeeId, fieldId, value }) => [
              `${employeeId} ${fieldId}`,
              value,
            ]
          )
        ),
      }
    : null

  const people = rows.map(({ id, work }) => {
    const person: ExportedPerson = { work }
    if (contacts) {
      const contact = contacts.get(id)
      person.personalContact = contact
        ? {
            primaryMobile: contact.primaryMobile,
            secondMobile: contact.secondMobile,
            personalEmail: contact.personalEmail,
            presentAddress: contact.presentAddress,
            permanentAddress: contact.permanentAddress,
          }
        : null
    }
    const personal = details?.get(id)
    if (include.has("personal")) {
      person.personal = personal
        ? {
            dateOfBirth: personal.dateOfBirth,
            gender: personal.gender,
            maritalStatus: personal.maritalStatus,
            spouseName: personal.spouseName,
            fatherName: personal.fatherName,
            motherName: personal.motherName,
            bloodGroup: personal.bloodGroup,
          }
        : null
    }
    if (include.has("religion")) person.religion = personal?.religion ?? null
    if (custom) {
      person.customFields = custom.fields.map((field) => ({
        name: field.name,
        value: custom.values.get(`${id} ${field.id}`) ?? null,
      }))
    }
    if (emergency) {
      person.emergencyContacts = emergency
        .filter(({ employeeId }) => employeeId === id)
        .map(({ name, relationship, phone }) => ({ name, relationship, phone }))
    }
    return person
  })

  // If this fails, the export fails too, so none goes unrecorded.
  await db.insert(activityLog).values({
    actorId: actor.userId,
    action: "employees.exported",
    details: { sections: ["work", ...include], count: people.length },
  })
  await tell(db, today, hasRole(db, "admin"), {
    kind: "employees_exported",
    by: actor.userId,
    text: `exported ${people.length} ${people.length === 1 ? "employee" : "employees"} to Excel`,
    path: "/activity",
    isApart: true,
  })
  return people
}

function byEmployee<T extends { employeeId: string }>(rows: T[]) {
  return new Map(rows.map((row) => [row.employeeId, row]))
}
