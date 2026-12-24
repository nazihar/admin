import { eq, sql } from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-postgres"
import { migrate } from "drizzle-orm/node-postgres/migrator"
import { Pool } from "pg"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import {
  activityLog,
  departments,
  designations,
  employees,
  jobHistory,
  statusHistory,
} from "./schema"

// These tests empty the database they use, so they refuse any but a local one.
const url = process.env.TEST_DATABASE_URL ?? ""
if (!["localhost", "127.0.0.1"].includes(new URL(url).hostname)) {
  throw new Error("TEST_DATABASE_URL must point to a local database")
}

const pool = new Pool({ connectionString: url })
const db = drizzle({ client: pool })

const refusal = async (query: PromiseLike<unknown>) => {
  try {
    await query
  } catch (error) {
    const { cause } = error as { cause?: { message: string } }
    return cause?.message ?? String(error)
  }
  return "accepted"
}

let count = 0
async function addEmployee() {
  count += 1
  const [employee] = await db
    .insert(employees)
    .values({
      fullName: `Sample Person ${count}`,
      companyEmail: `person${count}@example.com`,
      joiningDate: "2026-01-01",
    })
    .returning()
  return employee
}

beforeAll(async () => {
  await db.execute(sql`drop schema if exists drizzle cascade`)
  await db.execute(sql`drop schema public cascade`)
  await db.execute(sql`create schema public`)
  await migrate(db, { migrationsFolder: "db/migrations" })
})

afterAll(() => pool.end())

describe("employee IDs", () => {
  it("are given in order and look like NZ-0001", async () => {
    expect((await addEmployee()).code).toBe("NZ-0001")
    expect((await addEmployee()).code).toBe("NZ-0002")
  })

  it("are not reused, even after a row is removed", async () => {
    const removed = await addEmployee()
    await db.delete(employees).where(eq(employees.id, removed.id))

    expect((await addEmployee()).number).toBeGreaterThan(removed.number)
  })

  it("keep every digit after 9999", async () => {
    await db.execute(
      sql`alter table employees alter column number restart with 12345`
    )
    expect((await addEmployee()).code).toBe("NZ-12345")
  })
})

describe("employees", () => {
  it("can't share a company email, whatever the capitals", async () => {
    const { companyEmail } = await addEmployee()
    const message = await refusal(
      db.insert(employees).values({
        fullName: "Another Person",
        companyEmail: companyEmail.toUpperCase(),
        joiningDate: "2026-01-01",
      })
    )
    expect(message).toContain("employees_company_email_key")
  })
})

describe("dated history", () => {
  it("keeps old jobs, one per start date, and refuses a person as their own manager", async () => {
    const employee = await addEmployee()
    const [department] = await db
      .insert(departments)
      .values({ name: "Sample department" })
      .returning()
    const [designation] = await db
      .insert(designations)
      .values({ name: "Sample designation" })
      .returning()
    const job = {
      employeeId: employee.id,
      departmentId: department.id,
      designationId: designation.id,
      employmentType: "permanent" as const,
    }

    await db.insert(jobHistory).values([
      { ...job, effectiveFrom: "2026-01-01" },
      { ...job, effectiveFrom: "2027-01-01" },
    ])
    expect(await db.$count(jobHistory)).toBe(2)

    expect(
      await refusal(
        db.insert(jobHistory).values({ ...job, effectiveFrom: "2026-01-01" })
      )
    ).toContain("job_history_employee_date_key")
    expect(
      await refusal(
        db.insert(jobHistory).values({
          ...job,
          effectiveFrom: "2028-01-01",
          managerId: employee.id,
        })
      )
    ).toContain("job_history_not_own_manager")
  })

  it("accepts a leaving reason only for someone who has left", async () => {
    const employee = await addEmployee()
    const message = await refusal(
      db.insert(statusHistory).values({
        employeeId: employee.id,
        effectiveFrom: "2026-01-01",
        status: "confirmed",
        leavingReason: "Sample reason",
      })
    )
    expect(message).toContain("status_history_reason_when_left")
  })
})

describe("the activity log", () => {
  it("accepts new entries and refuses every change to old ones", async () => {
    await db.insert(activityLog).values({ action: "sample.viewed" })

    const refused = "The activity log cannot be changed"
    expect(
      await refusal(db.update(activityLog).set({ action: "changed" }))
    ).toBe(refused)
    expect(await refusal(db.delete(activityLog))).toBe(refused)
    expect(await refusal(db.execute(sql`truncate activity_log`))).toBe(refused)
    expect(await db.$count(activityLog)).toBe(1)
  })
})
