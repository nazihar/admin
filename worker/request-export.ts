import { and, asc, eq, inArray } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { z } from "zod"

import {
  activityLog,
  employees,
  officeEvents,
  requests,
  users,
} from "../db/schema"
import type { OfficeSummary } from "../shared/office-requests"
import type { ExportedRequest } from "../shared/request-export"
import type { RequestSummary } from "../shared/requests"
import { requireHr, type Actor } from "./actor"
import type { Database } from "./database"
import { parseInput } from "./input"
import { listOfficeRequests } from "./office-requests"
import { listRequests } from "./request-lists"
import { userName } from "./user-name"

type Context = { db: Database; actor: Actor; today: string }

const exportInput = z.strictObject({
  /** What the filters leave, or null for everything. */
  ids: z.array(z.uuid()).max(20_000).nullable(),
})

/** Other people's requests that HR sees under Approvals. It is logged. */
export async function exportRequests(
  { db, actor, today }: Context,
  input: unknown
): Promise<ExportedRequest[]> {
  requireHr(actor)
  const { ids } = parseInput(exportInput, input)
  const lists = await listRequests(db, actor, today, true)
  const chosen = choose(
    [...lists.toDecide, ...lists.waitingForOthers, ...lists.decided],
    ids
  )
  const answers = new Map([
    ...(await findAnswers(db, chosen)),
    ...(await findOfficeAnswers(db, chosen)),
  ])
  await logExport(db, actor, "requests.exported", chosen.length)
  return withAnswers(chosen, answers)
}

/** The same for what employees ask of IT, for whoever does IT's work. */
export async function exportOfficeRequests(
  context: Context,
  input: unknown
): Promise<ExportedRequest<OfficeSummary>[]> {
  const { db, actor } = context
  // It refuses everyone else.
  const { requests } = await listOfficeRequests(context, true)
  const chosen = choose(requests, parseInput(exportInput, input).ids)
  const answers = await findOfficeAnswers(db, chosen)
  await logExport(db, actor, "office_requests.exported", chosen.length)
  return withAnswers(chosen, answers)
}

function choose<Request extends RequestSummary>(
  requests: Request[],
  ids: string[] | null
) {
  const wanted = ids && new Set(ids)
  return requests.filter(({ id }) => !wanted || wanted.has(id))
}

type Answers = Pick<ExportedRequest, "managerApproval" | "answer">

const withAnswers = <Request extends RequestSummary>(
  requests: Request[],
  answers: Map<string, Answers>
): ExportedRequest<Request>[] =>
  requests.map((request) => ({
    request,
    ...(answers.get(request.id) ?? { managerApproval: null, answer: null }),
  }))

const logExport = (
  db: Database,
  actor: Actor,
  action: "requests.exported" | "office_requests.exported",
  count: number
) =>
  db
    .insert(activityLog)
    .values({ actorId: actor.userId, action, details: { count } })

const idsOf = (all: RequestSummary[], isOffice: boolean) =>
  all.filter(({ kind }) => (kind === "office") === isOffice).map(({ id }) => id)

async function findAnswers(
  db: Database,
  all: RequestSummary[]
): Promise<Map<string, Answers>> {
  const ids = idsOf(all, false)
  if (ids.length === 0) return new Map()
  const rows = await db
    .select({
      id: requests.id,
      managerApprovedBy: requests.managerApprovedBy,
      managerApprovedAt: requests.managerApprovedAt,
      decidedBy: requests.decidedBy,
      decidedAt: requests.decidedAt,
    })
    .from(requests)
    .where(inArray(requests.id, ids))
  const names = new Map(
    (
      await db
        .select({ id: users.id, user: userName(employees) })
        .from(users)
        .leftJoin(employees, eq(employees.id, users.employeeId))
    ).map(({ id, user }) => [id, user])
  )
  const answer = (userId: string | null, at: Date | null) => {
    const by = userId && names.get(userId)
    return by && at ? { by, at: at.toISOString() } : null
  }
  return new Map(
    rows.map((row) => [
      row.id,
      {
        managerApproval: answer(row.managerApprovedBy, row.managerApprovedAt),
        answer: answer(row.decidedBy, row.decidedAt),
      },
    ])
  )
}

async function findOfficeAnswers(
  db: Database,
  all: RequestSummary[]
): Promise<Map<string, Answers>> {
  const ids = idsOf(all, true)
  if (ids.length === 0) return new Map()
  const person = alias(employees, "person")
  const events = await db
    .select({
      id: officeEvents.requestId,
      kind: officeEvents.kind,
      at: officeEvents.at,
      by: userName(person),
    })
    .from(officeEvents)
    .innerJoin(users, eq(users.id, officeEvents.userId))
    .leftJoin(person, eq(person.id, users.employeeId))
    .where(
      and(
        inArray(officeEvents.requestId, ids),
        inArray(officeEvents.kind, ["approved", "done", "refused", "reopened"])
      )
    )
    .orderBy(asc(officeEvents.id))
  const answers = new Map<string, Answers>()
  for (const { id, kind, at, by } of events) {
    const found = answers.get(id) ?? { managerApproval: null, answer: null }
    const step = { by, at: at.toISOString() }
    if (kind === "approved") found.managerApproval = step
    // Once it is open again, nobody has answered it yet.
    else found.answer = kind === "reopened" ? null : step
    answers.set(id, found)
  }
  return answers
}
