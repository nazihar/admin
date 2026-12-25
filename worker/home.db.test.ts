import { eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it } from "vitest"

import { addSampleData, sampleSignIn } from "../db/sample-data"
import {
  activityLog,
  backups,
  employees,
  employmentTerms,
  statusHistory,
  users,
} from "../db/schema"
import { freshDatabase } from "../db/test-database"
import { findActor } from "./actor"
import { saveEmergencyContacts } from "./editing"
import { getHome } from "./home"

const today = "2026-12-01"
const { db, close } = await freshDatabase()
afterAll(close)

const hr = 1
const teamMember = 3
const manager = 5
const admin = 6

const homeOf = async (person: number) =>
  getHome(db, (await findActor(db, sampleSignIn(person), today))!, today)
const idOf = async (number: number) => {
  const [row] = await db
    .select()
    .from(employees)
    .where(eq(employees.number, number))
  return row.id
}

beforeAll(async () => {
  await addSampleData(db)
  await db.insert(employmentTerms).values([
    // On probation, and the end has passed.
    { employeeId: await idOf(3), probationEnd: "2026-11-20" },
    // Confirmed already, so the old probation date doesn't matter.
    {
      employeeId: await idOf(2),
      probationEnd: "2026-11-20",
      contractEnd: "2026-12-20",
    },
    { employeeId: await idOf(4), contractEnd: "2027-06-01" },
    { employeeId: await idOf(7), contractEnd: "2026-12-05" },
  ])
  await db.insert(statusHistory).values([
    {
      employeeId: await idOf(5),
      effectiveFrom: "2026-12-10",
      status: "left",
    },
    {
      employeeId: await idOf(hr),
      effectiveFrom: "2026-12-11",
      status: "notice",
    },
  ])
})

it("shows HR everyone's dates, but not planned changes about themselves", async () => {
  const { upcoming } = await homeOf(hr)
  expect(
    upcoming.map(({ kind, date, employee }) => [kind, date, employee.code])
  ).toEqual([
    ["probation_ends", "2026-11-20", "NZ-0003"],
    ["status_change", "2026-12-10", "NZ-0005"],
    ["contract_ends", "2026-12-20", "NZ-0002"],
  ])
})

it("shows others only their own dates and their team's", async () => {
  const codes = async (person: number) =>
    (await homeOf(person)).upcoming.map(({ employee }) => employee.code)
  expect(await codes(teamMember)).toEqual(["NZ-0003"])
  // Nobody learns here that a manager is about to leave.
  expect(await codes(manager)).toEqual(["NZ-0003"])
  expect(await codes(admin)).toEqual([])
})

it("lists incomplete records for HR only", async () => {
  const { incomplete } = await homeOf(hr)
  const codes = incomplete!.map(({ employee }) => employee.code)
  expect(codes).toContain("NZ-0003")
  expect(codes).not.toContain("NZ-0001")
  expect(codes).not.toContain("NZ-0007")

  for (const person of [teamMember, manager, admin]) {
    const home = await homeOf(person)
    expect(home).not.toHaveProperty("incomplete")
    expect(home).not.toHaveProperty("ownChanges")
    expect(home.myMissing).toEqual(["emergencyContact", "dateOfBirth"])
  }
})

it("tells HR when someone changes their own emergency contacts", async () => {
  const save = async (person: number) =>
    saveEmergencyContacts(
      {
        db,
        actor: (await findActor(db, sampleSignIn(person), today))!,
        code: "NZ-0003",
        today,
      },
      [{ name: "Sample", relationship: "Sister", phone: "01000 000009" }]
    )
  await save(hr)
  expect((await homeOf(hr)).ownChanges).toEqual([])

  await save(teamMember)
  await save(teamMember)
  expect((await homeOf(hr)).ownChanges).toEqual([
    {
      employee: { code: "NZ-0003", fullName: "Champa Testwala" },
      parts: ["emergencyContacts"],
      changedAt: expect.any(String) as string,
    },
  ])
  expect((await homeOf(teamMember)).myMissing).toEqual(["dateOfBirth"])
})

it("warns admins when someone shows many ID numbers within an hour", async () => {
  const [{ id: hrUser }] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.employeeId, await idOf(hr)))
  const show = async (number: number, field: string) =>
    db.insert(activityLog).values({
      actorId: hrUser,
      action: "official_id.revealed",
      employeeId: await idOf(number),
      details: { field },
    })

  for (const field of ["nid", "passport", "tin"]) {
    for (const person of [2, 3, 4]) await show(person, field)
  }
  await show(2, "nid")
  expect((await homeOf(admin)).manyReveals).toEqual([])

  await show(5, "nid")
  expect((await homeOf(admin)).manyReveals).toMatchObject([
    { person: { code: "NZ-0001" }, count: 10 },
  ])
  expect(await homeOf(hr)).not.toHaveProperty("manyReveals")
})

it("tells admins when the nightly backup is missing", async () => {
  expect((await homeOf(admin)).missedBackup).toEqual({ lastAt: null })
  expect(await homeOf(hr)).not.toHaveProperty("missedBackup")

  const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000)
  const old = hoursAgo(31)
  await db.insert(backups).values({ at: old, name: "daily-1", size: 1 })
  expect((await homeOf(admin)).missedBackup).toEqual({
    lastAt: old.toISOString(),
  })
  await db
    .insert(backups)
    .values({ at: hoursAgo(20), name: "daily-2", size: 1 })
  expect(await homeOf(admin)).not.toHaveProperty("missedBackup")
})
