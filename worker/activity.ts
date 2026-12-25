import { and, desc, eq, inArray, lt } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { z } from "zod"

import { activityLog, employees, users } from "../db/schema"
import {
  activityActions,
  activityKinds,
  type ActivityAction,
  type ActivityPage,
} from "../shared/activity"
import { requireAdmin, type Actor } from "./actor"
import type { Database } from "./database"
import { parseInput } from "./input"
import { nameOrNull, userName } from "./user-name"

const pageSize = 50

const query = z.object({
  before: z.coerce.number().int().positive().optional(),
  kind: z.array(z.enum(activityKinds)).default([]),
})

/**
 * Only names of fields, sections and roles leave the server. An admin has no
 * access to private details, so dates and new statuses stay out.
 */
function aboutOf(details: unknown): string[] {
  const { fields, sections, field, section, part, list, to } =
    details as Record<string, unknown>
  const names = [fields, sections, to].find(Array.isArray) ?? [
    field ?? section ?? part ?? list,
  ]
  return names.filter((name) => typeof name === "string")
}

/** Newest first. */
export async function getActivity(
  db: Database,
  actor: Actor,
  input: unknown
): Promise<ActivityPage> {
  requireAdmin(actor)
  const { before, kind } = parseInput(query, input)
  const known = Object.keys(activityActions) as ActivityAction[]
  const actions = known.filter(
    (action) => kind.length === 0 || kind.includes(activityActions[action])
  )

  const doer = alias(employees, "doer")
  const rows = await db
    .select({
      id: activityLog.id,
      at: activityLog.at,
      action: activityLog.action,
      details: activityLog.details,
      actor: userName(doer),
      code: employees.code,
      fullName: employees.fullName,
    })
    .from(activityLog)
    .leftJoin(users, eq(users.id, activityLog.actorId))
    .leftJoin(doer, eq(doer.id, users.employeeId))
    .leftJoin(employees, eq(employees.id, activityLog.employeeId))
    .where(
      and(
        inArray(activityLog.action, actions),
        before ? lt(activityLog.id, before) : undefined
      )
    )
    .orderBy(desc(activityLog.id))
    .limit(pageSize + 1)

  const shown = rows.slice(0, pageSize)
  return {
    entries: shown.map((row) => ({
      id: row.id,
      at: row.at.toISOString(),
      actor: nameOrNull(row.actor),
      action: row.action as ActivityAction,
      employee:
        row.code !== null && row.fullName !== null
          ? { code: row.code, fullName: row.fullName }
          : null,
      about: aboutOf(row.details),
    })),
    before: rows.length > pageSize ? shown[pageSize - 1].id : null,
  }
}
