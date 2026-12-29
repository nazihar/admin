import { and, asc, eq, inArray, ne } from "drizzle-orm"
import { z } from "zod"

import { activityLog, departments, employees, leaveEntries } from "../db/schema"
import { mostImported } from "../shared/import-result"
import { yearOf } from "../shared/leave-days"
import type {
  LeaveBalanceSheet,
  LeaveImportProblem,
  LeaveImportResult,
} from "../shared/leave-import"
import { requireHr, type Actor } from "./actor"
import { currentJobs, currentStatuses, managesSomeone } from "./current"
import type { Database } from "./database"
import { hasRole } from "./has-role"
import { parseInput } from "./input"
import { balanceOf, bringAllUpToDate } from "./leave-entries"
import { getLeaveSettings } from "./leave-settings"
import { tell } from "./news"
import { Refusal } from "./refusal"

const note = "Balance from Excel"

/**
 * Everyone who works here, or only those who report to a manager, with their
 * balances. Locks their rows.
 */
async function loadBalances(db: Database, today: string, managerId?: string) {
  const settings = await getLeaveSettings(db)
  const statuses = currentStatuses(db, today)
  const jobs = currentJobs(db, today)
  const working = await db
    .select({ id: employees.id, department: departments.name })
    .from(employees)
    .innerJoin(statuses, eq(statuses.employeeId, employees.id))
    .leftJoin(jobs, eq(jobs.employeeId, employees.id))
    .leftJoin(departments, eq(departments.id, jobs.departmentId))
    .where(
      and(
        ne(statuses.status, "left"),
        managerId ? eq(jobs.managerId, managerId) : undefined
      )
    )
  const departmentOf = new Map(
    working.map(({ id, department }) => [id, department])
  )
  const people = await db
    .select({
      id: employees.id,
      number: employees.number,
      fullName: employees.fullName,
      joiningDate: employees.joiningDate,
    })
    .from(employees)
    .where(inArray(employees.id, [...departmentOf.keys()]))
    .orderBy(asc(employees.number))
    .for("update")

  const entries = await bringAllUpToDate(db, people, settings, today)
  const types = settings.types.filter(
    ({ active, grant }) => active && grant !== "none"
  )
  const year = yearOf(today)
  return {
    types,
    people: people.map(({ id, number, fullName }) => ({
      id,
      number,
      fullName,
      department: departmentOf.get(id) ?? null,
      left: Object.fromEntries(
        types.map((type) => [type.id, balanceOf(entries.get(id)!, type, year)])
      ),
    })),
  }
}

/** HR gets everyone, and a manager the people who report to them. */
export async function getBalanceSheet(
  db: Database,
  actor: Actor,
  today: string
): Promise<LeaveBalanceSheet> {
  const isHr = actor.roles.includes("hr")
  if (!isHr && !(await managesSomeone(db, actor.employeeId, today))) {
    throw new Refusal("not_allowed")
  }
  const { types, people } = await db.transaction((tx) =>
    loadBalances(tx, today, isHr ? undefined : actor.employeeId!)
  )
  return {
    types: types.map(({ id, name }) => ({ id, name })),
    people: people.map(({ number, fullName, department, left }) => ({
      number,
      fullName,
      department,
      left,
    })),
  }
}

const exportInput = z.strictObject({
  /** The employee numbers that the filters leave, or null for everyone. */
  numbers: z.array(z.int()).max(10_000).nullable(),
})

/** What HR saves as a file, which is written to the log. */
export async function exportBalances(
  db: Database,
  actor: Actor,
  today: string,
  input: unknown
): Promise<LeaveBalanceSheet> {
  requireHr(actor)
  const { numbers } = parseInput(exportInput, input)
  const { types, people } = await getBalanceSheet(db, actor, today)
  const wanted = numbers && new Set(numbers)
  const chosen = people.filter(({ number }) => !wanted || wanted.has(number))
  await db.insert(activityLog).values({
    actorId: actor.userId,
    action: "leave.exported",
    details: { count: chosen.length },
  })
  await tell(db, today, hasRole(db, "admin"), {
    kind: "employees_exported",
    by: actor.userId,
    text: `exported the leave balances of ${chosen.length} ${chosen.length === 1 ? "person" : "people"} to Excel`,
    path: "/activity",
    isApart: true,
  })
  return { types, people: chosen }
}

const importInput = z.strictObject({
  people: z
    .array(
      z.strictObject({
        number: z.unknown(),
        left: z.record(z.uuid(), z.unknown()),
      })
    )
    .min(1)
    .max(mostImported),
  /** False only checks the list and saves nothing. */
  save: z.boolean(),
})
const daysLeft = z.number().multipleOf(0.5).min(0).max(366)

/**
 * Sets the balances in the list, all of them or none. Each difference is an
 * entry of its own, like a correction by hand.
 */
export async function importBalances(
  db: Database,
  actor: Actor,
  today: string,
  input: unknown
): Promise<LeaveImportResult> {
  requireHr(actor)
  const { people: sent, save } = parseInput(importInput, input)

  return db.transaction(async (tx) => {
    const { types, people } = await loadBalances(tx, today)
    const byNumber = new Map(people.map((person) => [person.number, person]))
    const typeIds = new Set(types.map(({ id }) => id))
    const problems: LeaveImportProblem[] = []
    const changes: (typeof leaveEntries.$inferInsert)[] = []
    const seen = new Set<unknown>()

    sent.forEach(({ number, left }, row) => {
      const person = byNumber.get(number as number)
      if (!person || seen.has(number)) {
        const code = person ? "repeated" : "unknown"
        problems.push({ row, field: "number", code })
        return
      }
      seen.add(number)

      for (const [typeId, value] of Object.entries(left)) {
        const wanted = daysLeft.safeParse(value)
        if (!wanted.success || !typeIds.has(typeId)) {
          problems.push({ row, field: typeId, code: "invalid" })
          continue
        }
        const days = wanted.data - person.left[typeId]
        if (days === 0) continue
        if (person.id === actor.employeeId) {
          problems.push({ row, field: typeId, code: "own" })
          continue
        }
        changes.push({
          employeeId: person.id,
          typeId,
          kind: "corrected",
          year: yearOf(today),
          days,
          note,
          createdBy: actor.userId,
        })
      }
    })

    const saved = save && problems.length === 0 && changes.length > 0
    if (saved) {
      await tx.insert(leaveEntries).values(changes)
      const changed = new Set(changes.map(({ employeeId }) => employeeId))
      await tx.insert(activityLog).values(
        [...changed].map((employeeId) => ({
          actorId: actor.userId,
          action: "leave.corrected",
          employeeId,
          details: { part: "leave", from: "import" },
        }))
      )
    }
    return { problems, changes: changes.length, saved }
  })
}
