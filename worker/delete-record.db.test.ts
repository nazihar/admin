import { eq } from "drizzle-orm"
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest"

import { addSampleData, sampleSignIn } from "../db/sample-data"
import {
  activityLog,
  employees,
  jobHistory,
  leaveEntries,
  leaveTypes,
  officeSettings,
  userRoles,
  users,
} from "../db/schema"
import { freshDatabase } from "../db/test-database"
import { findActor } from "./actor"
import { addHrNote } from "./background"
import { deleteRecord } from "./delete-record"
import {
  addEmployee,
  getEmployee,
  getNewEmployeeOptions,
  listEmployees,
} from "./employees"
import { enterLeave } from "./leave-requests"
import { correctBalance, getEmployeeLeave } from "./leave"

const { db, close } = await freshDatabase()
afterAll(close)
beforeAll(async () => {
  await addSampleData(db)
  await db.update(officeSettings).set({ leaveStartsOn: "2026-12-01" })
})

const today = "2026-12-25"
const [hr, colleague, manager, admin] = [1, 2, 5, 6]
const actor = async (person: number) =>
  (await findActor(db, sampleSignIn(person), today))!
const on = async (code: string, person = hr) => ({
  db,
  actor: await actor(person),
  code,
  today,
})
const remove = async (code: string, person = hr) =>
  deleteRecord(await on(code, person))
const canDelete = async (code: string) =>
  (await getEmployee(db, await actor(hr), code, today)).canDelete

let number = 900
let code: string
let id: string
beforeEach(async () => {
  number += 1
  const options = await getNewEmployeeOptions(db, await actor(hr))
  ;({ code } = await addEmployee(db, await actor(hr), today, {
    number,
    fullName: "Mistake Example",
    nameBangla: null,
    companyEmail: `mistake${number}@example.com`,
    joiningDate: "2026-12-01",
    primaryMobile: "01000 000000",
    departmentId: options.departments[0].id,
    designationId: options.designations[0].id,
    employmentType: "permanent",
    managerId: null,
    locationId: null,
    status: "probation",
    giveLogin: true,
  }))
  ;[{ id }] = await db
    .select({ id: employees.id })
    .from(employees)
    .where(eq(employees.code, code))
})

it("deletes a new record with its login, and keeps the log", async () => {
  // Looking at the leave gives the days of the year, which is no history.
  const { balances } = await getEmployeeLeave(await on(code))
  // Neither is a change of a yearly type, which corrects everyone's days.
  await db.insert(leaveEntries).values({
    employeeId: id,
    typeId: balances[0].type.id,
    kind: "corrected",
    year: 2026,
    days: 1,
    note: "The yearly days changed",
    createdBy: (await actor(hr)).userId,
  })
  expect(await canDelete(code)).toBe(true)
  await remove(code)

  const people = await listEmployees(db, await actor(hr), today)
  expect(people.map((person) => person.code)).not.toContain(code)
  expect(await db.select().from(users).where(eq(users.employeeId, id))).toEqual(
    []
  )
  const entries = await db
    .select()
    .from(activityLog)
    .where(eq(activityLog.employeeId, id))
  expect(entries.map(({ action }) => action)).toContain("employee.added")
  expect(entries.at(-1)).toMatchObject({
    action: "employee.deleted",
    details: { field: code },
  })
})

it("is for HR only, and never for one's own record", async () => {
  for (const person of [colleague, manager, admin]) {
    await expect(remove(code, person)).rejects.toMatchObject({
      code: "not_allowed",
    })
  }
  await expect(remove("NG-0001")).rejects.toMatchObject({ code: "not_allowed" })
})

it.each<[string, () => Promise<unknown>]>([
  ["a note", async () => addHrNote(await on(code), { note: "Sample" })],
  [
    "leave",
    async () => {
      const [type] = await db
        .select()
        .from(leaveTypes)
        .where(eq(leaveTypes.name, "Sick leave"))
      await enterLeave(await on(code), {
        typeId: type.id,
        startsOn: "2026-12-21",
        endsOn: "2026-12-21",
        halfDay: null,
        note: null,
      })
    },
  ],
  [
    "a balance from HR",
    async () => {
      const { balances } = await getEmployeeLeave(await on(code))
      await correctBalance(await on(code), {
        typeId: balances[0].type.id,
        left: 20,
        note: "Sample",
      })
    },
  ],
  [
    "a team",
    () =>
      db
        .update(jobHistory)
        .set({ managerId: id })
        .where(eq(jobHistory.managerId, jobHistory.managerId)),
  ],
  [
    "a used login",
    () =>
      db
        .update(users)
        .set({ authUserId: `used-${number}` })
        .where(eq(users.employeeId, id)),
  ],
  [
    "a role",
    async () => {
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.employeeId, id))
      await db.insert(userRoles).values({ userId: user.id, role: "admin" })
    },
  ],
])("keeps a record with %s", async (_what, happen) => {
  await happen()

  expect(await canDelete(code)).toBe(false)
  await expect(remove(code)).rejects.toMatchObject({ code: "has_history" })
})
