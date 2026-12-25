import { eq, inArray, or, sql } from "drizzle-orm"
import { z } from "zod"

import {
  activityLog,
  customFields,
  customValues,
  departments,
  designations,
  employees,
  jobHistory,
  locations,
  personalContacts,
  personalDetails,
  statusHistory,
} from "../db/schema"
import { importedPerson, type ImportedPerson } from "../shared/import"
import {
  mostImported,
  type ImportProblem,
  type ImportResult,
} from "../shared/import-result"
import type { JobListName } from "../shared/lists"
import { requireHr, type Actor } from "./actor"
import { isValidAnswer } from "./custom-fields"
import type { Database } from "./database"
import { explainRefusals, parseInput } from "./input"
import { getLists } from "./lists"
import { findLogins, giveNewEmployeesLogins } from "./users"

const importInput = z.strictObject({
  people: z.array(z.unknown()).min(1).max(mostImported),
  /** False only checks the list and saves nothing. */
  save: z.boolean(),
  /** Lets everyone sign in with their company email, as ordinary employees. */
  giveLogins: z.boolean().default(false),
})

const lists = [
  { list: "departments", field: "department", table: departments },
  { list: "designations", field: "designation", table: designations },
  { list: "locations", field: "location", table: locations },
] as const

/** Names and emails that differ only in capitals are the same. */
const plain = (text: string) => text.trim().toLowerCase()

/**
 * Checks everyone in the list, then adds all of them or nobody. Nothing is
 * saved while there is a problem, so HR can correct the file and try again.
 */
export async function importEmployees(
  db: Database,
  actor: Actor,
  today: string,
  input: unknown
): Promise<ImportResult> {
  requireHr(actor)
  const { people: sent, save, giveLogins } = parseInput(importInput, input)

  const { people, problems } = readPeople(sent)
  problems.push(...(await findConflicts(db, people)))
  problems.push(...(await checkCustomAnswers(db, people)))
  problems.sort((one, other) => one.row - other.row)

  const known = await getLists(db, actor)
  const newNames = Object.fromEntries(
    lists.map(({ list, field }) => {
      const existing = new Set(known[list].map(({ name }) => plain(name)))
      const missing = new Map<string, string>()
      for (const { person } of people) {
        const name = person[field]
        if (name && !existing.has(plain(name)) && !missing.has(plain(name))) {
          missing.set(plain(name), name)
        }
      }
      return [list, [...missing.values()].sort()]
    })
  ) as Record<JobListName, string[]>

  const signingIn = await findLogins(
    db,
    people.map(({ person }) => person.companyEmail)
  )
  const existingLogins = people
    .map(({ person }) => person.companyEmail)
    .filter((email) => signingIn.has(plain(email)))

  const added = save && problems.length === 0
  if (added) {
    await explainRefusals(
      db.transaction(async (tx) => {
        const logins = await addPeople(
          tx,
          actor,
          people.map(({ person }) => person),
          newNames
        )
        if (giveLogins) await giveNewEmployeesLogins(tx, actor, today, logins)
      })
    )
  }
  return { problems, newNames, existingLogins, added }
}

type PersonInRow = { row: number; person: ImportedPerson }

function readPeople(sent: unknown[]) {
  const people: PersonInRow[] = []
  const problems: ImportProblem[] = []
  sent.forEach((value, row) => {
    const parsed = importedPerson.safeParse(value)
    if (parsed.success) {
      people.push({ row, person: parsed.data })
      return
    }
    // For HR's own fields, such as "custom.1b2c…", the ID is needed too.
    const fields = parsed.error.issues.map(({ path }) =>
      path.slice(0, path[0] === "custom" ? 2 : 1).join(".")
    )
    for (const field of new Set(fields)) {
      problems.push({ row, field, code: "invalid" })
    }
  })
  return { people, problems }
}

/** Numbers and emails must be free, and managers must exist. */
async function findConflicts(
  db: Database,
  people: PersonInRow[]
): Promise<ImportProblem[]> {
  if (people.length === 0) return []

  const numbers = people.flatMap(({ person }) =>
    person.managerNumber === null
      ? [person.number]
      : [person.number, person.managerNumber]
  )
  const existing = await db
    .select({ number: employees.number, email: employees.companyEmail })
    .from(employees)
    .where(
      or(
        inArray(employees.number, [...new Set(numbers)]),
        inArray(
          sql`lower(${employees.companyEmail})`,
          people.map(({ person }) => plain(person.companyEmail))
        )
      )
    )
  const usedNumbers = new Set(existing.map(({ number }) => number))
  const usedEmails = new Set(existing.map(({ email }) => plain(email)))
  const inFile = new Set(people.map(({ person }) => person.number))

  const problems: ImportProblem[] = []
  const seenNumbers = new Set<number>()
  const seenEmails = new Set<string>()
  for (const { row, person } of people) {
    const { number, managerNumber } = person
    const email = plain(person.companyEmail)
    const report = (field: string, code: ImportProblem["code"]) =>
      problems.push({ row, field, code })

    if (usedNumbers.has(number)) report("number", "taken")
    else if (seenNumbers.has(number)) report("number", "repeated")
    if (usedEmails.has(email)) report("companyEmail", "taken")
    else if (seenEmails.has(email)) report("companyEmail", "repeated")
    if (managerNumber === number) report("managerNumber", "invalid")
    else if (
      managerNumber !== null &&
      !usedNumbers.has(managerNumber) &&
      !inFile.has(managerNumber)
    ) {
      report("managerNumber", "unknown")
    }
    seenNumbers.add(number)
    seenEmails.add(email)
  }
  return problems
}

async function checkCustomAnswers(
  db: Database,
  people: PersonInRow[]
): Promise<ImportProblem[]> {
  if (people.every(({ person }) => Object.keys(person.custom).length === 0)) {
    return []
  }
  const fields = await db
    .select()
    .from(customFields)
    .where(eq(customFields.active, true))
  return people.flatMap(({ row, person }) =>
    Object.entries(person.custom)
      .filter(([id, value]) => {
        const field = fields.find((known) => known.id === id)
        return !field || (value !== "" && !isValidAnswer(field, value))
      })
      .map(([id]) => ({
        row,
        field: `custom.${id}`,
        code: "invalid" as const,
      }))
  )
}

async function addPeople(
  tx: Database,
  actor: Actor,
  people: ImportedPerson[],
  newNames: Record<JobListName, string[]>
) {
  const listIds: Record<string, Map<string, string>> = {}
  for (const { list, field, table } of lists) {
    if (newNames[list].length > 0) {
      const entries = await tx
        .insert(table)
        .values(newNames[list].map((name) => ({ name })))
        .returning({ id: table.id, name: table.name })
      await tx.insert(activityLog).values(
        entries.map((entry) => ({
          actorId: actor.userId,
          action: "list.added",
          details: { list, ...entry },
        }))
      )
    }
    const all = await tx.select({ id: table.id, name: table.name }).from(table)
    listIds[field] = new Map(all.map(({ id, name }) => [plain(name), id]))
  }

  const added = await tx
    .insert(employees)
    .values(
      people.map((person) => ({
        number: person.number,
        fullName: person.fullName,
        nameBangla: person.nameBangla,
        companyEmail: person.companyEmail,
        joiningDate: person.joiningDate,
      }))
    )
    .returning({ id: employees.id, number: employees.number })
  const ids = new Map(added.map(({ id, number }) => [number, id]))

  const managers = people.flatMap(({ managerNumber }) => managerNumber ?? [])
  const earlier = managers.filter((number) => !ids.has(number))
  if (earlier.length > 0) {
    const rows = await tx
      .select({ id: employees.id, number: employees.number })
      .from(employees)
      .where(inArray(employees.number, earlier))
    for (const { id, number } of rows) ids.set(number, id)
  }

  const withId = people.map((person) => ({
    ...person,
    employeeId: ids.get(person.number)!,
  }))
  await tx.insert(personalContacts).values(
    withId.map((person) => ({
      employeeId: person.employeeId,
      primaryMobile: person.primaryMobile,
      secondMobile: person.secondMobile,
      personalEmail: person.personalEmail,
      presentAddress: person.presentAddress,
      permanentAddress: person.permanentAddress,
    }))
  )
  await tx.insert(personalDetails).values(
    withId.map((person) => ({
      employeeId: person.employeeId,
      dateOfBirth: person.dateOfBirth,
      gender: person.gender,
      maritalStatus: person.maritalStatus,
      spouseName: person.spouseName,
      fatherName: person.fatherName,
      motherName: person.motherName,
      bloodGroup: person.bloodGroup,
      religion: person.religion,
    }))
  )
  await tx.insert(jobHistory).values(
    withId.map((person) => ({
      employeeId: person.employeeId,
      effectiveFrom: person.joiningDate,
      departmentId: listIds.department.get(plain(person.department))!,
      designationId: listIds.designation.get(plain(person.designation))!,
      locationId: person.location
        ? listIds.location.get(plain(person.location))!
        : null,
      employmentType: person.employmentType,
      managerId: person.managerNumber ? ids.get(person.managerNumber)! : null,
    }))
  )
  await tx.insert(statusHistory).values(
    withId.map((person) => ({
      employeeId: person.employeeId,
      effectiveFrom: person.joiningDate,
      status: person.status,
    }))
  )
  const answers = withId.flatMap(({ employeeId, custom }) =>
    Object.entries(custom)
      .filter(([, value]) => value !== "")
      .map(([fieldId, value]) => ({ employeeId, fieldId, value }))
  )
  if (answers.length > 0) await tx.insert(customValues).values(answers)
  await tx.insert(activityLog).values(
    withId.map(({ employeeId }) => ({
      actorId: actor.userId,
      action: "employee.added",
      employeeId,
      details: { from: "import" },
    }))
  )
  return withId.map(({ employeeId, companyEmail }) => ({
    employeeId,
    email: companyEmail,
  }))
}
