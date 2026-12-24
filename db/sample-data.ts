import {
  departments,
  designations,
  employees,
  jobHistory,
  locations,
  personalContacts,
  personalDetails,
  statusHistory,
  userRoles,
  users,
} from "./schema"
import type { Database } from "../worker/database"

type Role = (typeof userRoles.$inferInsert)["role"]
type Status = (typeof statusHistory.$inferInsert)["status"]

type SamplePerson = {
  name: string
  department: string
  designation: string
  status: Status
  /** Position in the list of the person they report to. */
  manager?: number
  roles?: Role[]
}

/** Made-up people for tests and local use. Never add a real one. */
export const samplePeople: SamplePerson[] = [
  {
    name: "Ayesha Sample",
    department: "HR",
    designation: "HR Manager",
    status: "confirmed",
    roles: ["hr"],
  },
  {
    name: "Babul Example",
    department: "Accounts",
    designation: "Accountant",
    status: "confirmed",
    manager: 1,
  },
  {
    name: "Champa Testwala",
    department: "IT",
    designation: "Software Engineer",
    status: "probation",
    manager: 5,
  },
  {
    name: "Dipu Placeholder",
    department: "Sales",
    designation: "Sales Executive",
    status: "confirmed",
    manager: 8,
  },
  {
    name: "Esha Demo",
    department: "Operations",
    designation: "Operations Lead",
    status: "notice",
    manager: 1,
  },
  {
    name: "Farid Specimen",
    department: "IT",
    designation: "Support Engineer",
    status: "confirmed",
    manager: 5,
    roles: ["admin"],
  },
  {
    name: "Gita Mockup",
    department: "Accounts",
    designation: "Senior Accountant",
    status: "left",
    manager: 1,
  },
  {
    name: "Hasan Dummyname-Longsurname",
    department: "Sales",
    designation: "Regional Sales Manager",
    status: "confirmed",
    manager: 1,
  },
]

/** The made-up sign-in ID of the person at a position in the list. */
export const sampleSignIn = (position: number) => `sample-${position}`

/** Fills an empty database. Positions count from 1, like the employee numbers. */
export async function addSampleData(db: Database) {
  const unique = (values: string[]) =>
    [...new Set(values)].map((name) => ({ name }))
  const idsByName = (rows: { id: string; name: string }[]) =>
    new Map(rows.map((row) => [row.name, row.id]))

  const departmentIds = idsByName(
    await db
      .insert(departments)
      .values(unique(samplePeople.map((person) => person.department)))
      .returning()
  )
  const designationIds = idsByName(
    await db
      .insert(designations)
      .values(unique(samplePeople.map((person) => person.designation)))
      .returning()
  )
  const [office] = await db
    .insert(locations)
    .values({ name: "Head office" })
    .returning()

  const people = await db
    .insert(employees)
    .values(
      samplePeople.map((person, index) => ({
        number: index + 1,
        fullName: person.name,
        companyEmail: `person${index + 1}@example.com`,
        joiningDate: "2026-01-04",
      }))
    )
    .returning()

  for (const [index, person] of samplePeople.entries()) {
    const employeeId = people[index].id
    await db.insert(personalContacts).values({
      employeeId,
      primaryMobile: `01000 00000${index + 1}`,
      presentAddress: `${index + 1} Example Road, Dhaka`,
    })
    await db
      .insert(personalDetails)
      .values({ employeeId, religion: "Sample religion" })
    await db.insert(jobHistory).values({
      employeeId,
      effectiveFrom: "2026-01-04",
      departmentId: departmentIds.get(person.department)!,
      designationId: designationIds.get(person.designation)!,
      employmentType: "permanent",
      managerId: person.manager ? people[person.manager - 1].id : null,
      locationId: office.id,
    })
    await db.insert(statusHistory).values([
      { employeeId, effectiveFrom: "2026-01-04", status: "probation" },
      ...(person.status === "probation"
        ? []
        : [
            {
              employeeId,
              effectiveFrom: "2026-07-01",
              status: person.status,
              leavingReason: person.status === "left" ? "Sample reason" : null,
            },
          ]),
    ])
    const [user] = await db
      .insert(users)
      .values({
        authUserId: sampleSignIn(index + 1),
        email: `person${index + 1}@example.com`,
        employeeId,
      })
      .returning()
    for (const role of person.roles ?? []) {
      await db.insert(userRoles).values({ userId: user.id, role })
    }
  }
}
