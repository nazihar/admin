import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNull,
  notInArray,
  sql,
  type SQL,
} from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { z } from "zod"

import {
  employees,
  equipment,
  equipmentHolders,
  officeEvents,
  officeRequests,
  users,
} from "../db/schema"
import {
  isOpen,
  officeKinds,
  type OfficeDetails,
  type OfficeEvent,
  type OfficeStatus,
  type OfficeRequests,
  type OfficeSummary,
} from "../shared/office-requests"
import type { Actor } from "./actor"
import { approversOf } from "./approvers"
import type { Database } from "./database"
import { log } from "./editing"
import { giveTo } from "./equipment"
import { worksForIt } from "./has-role"
import { parseInput } from "./input"
import {
  tellMovedOfficeRequests,
  readOffice,
  settleMessages,
  settleOffice,
  tellOfficeAnswer,
  tellOfficeStarted,
  tellWhoAnswersOffice,
} from "./office-emails"
import { Refusal } from "./refusal"
import { userName } from "./user-name"

// What employees ask of IT. New equipment needs the manager's approval first,
// and everything else goes straight to IT. If the manager can't answer, it
// goes to IT too, for as long as that lasts. worker/office-emails.ts tells
// whoever has to do something.

type Context = { db: Database; actor: Actor; today: string }

const text = (longest: number) => z.string().trim().min(1).max(longest)
const optionalText = (longest: number) =>
  z
    .string()
    .trim()
    .max(longest)
    .nullable()
    .transform((words) => words || null)

const newRequest = z.strictObject({
  kind: z.enum(officeKinds),
  subject: text(120),
  details: optionalText(2000),
  equipmentId: z.uuid().nullable(),
})
const messageInput = z.strictObject({ message: text(1000) })
const doneInput = z.strictObject({ message: optionalText(1000) })
const decisionInput = z.discriminatedUnion("approve", [
  z.object({ approve: z.literal(true) }),
  z.object({ approve: z.literal(false), reason: text(1000) }),
])
const givingInput = z.strictObject({
  equipmentId: z.uuid(),
  date: z.iso.date(),
})

const closedShown = 200

/** Every office request, with whose turn it is today. */
function requestsOf(db: Database, today: string) {
  const approvers = approversOf(db, today)
  const latest = db
    .selectDistinctOn([officeEvents.requestId], {
      requestId: officeEvents.requestId,
      kind: officeEvents.kind,
      employeeId: users.employeeId,
    })
    .from(officeEvents)
    .innerJoin(users, eq(users.id, officeEvents.userId))
    .orderBy(officeEvents.requestId, desc(officeEvents.id))
    .as("latest")
  const byOthersAt = sql<Date | null>`(
    select max(${officeEvents.at}) from ${officeEvents}
    join ${users} on ${users.id} = ${officeEvents.userId}
    where ${officeEvents.requestId} = ${officeRequests.id}
      and ${users.employeeId} is distinct from ${officeRequests.employeeId}
  )`
  const status = sql<OfficeStatus>`case
    when ${officeRequests.status} = 'pending'
      and not coalesce(${approvers.canManagerAnswer}, false) then 'new'
    else ${officeRequests.status} end`

  return {
    approvers,
    status,
    query: db
      .select({
        id: officeRequests.id,
        employeeId: officeRequests.employeeId,
        managerId: approvers.managerId,
        officeKind: officeRequests.kind,
        subject: officeRequests.subject,
        status,
        employee: { code: employees.code, fullName: employees.fullName },
        sentAt: officeRequests.createdAt,
        decidedAt: byOthersAt.mapWith(officeEvents.at),
        hasNews: sql<boolean>`coalesce(${byOthersAt} > ${officeRequests.seenAt}, false)`,
        isAsking: sql<boolean>`coalesce(${latest.kind} = 'message'
          and ${latest.employeeId} = ${officeRequests.employeeId}, false)`,
      })
      .from(officeRequests)
      .innerJoin(employees, eq(employees.id, officeRequests.employeeId))
      .leftJoin(approvers, eq(approvers.employeeId, officeRequests.employeeId))
      .leftJoin(latest, eq(latest.requestId, officeRequests.id))
      .$dynamic(),
  }
}

type Row = Awaited<ReturnType<typeof requestsOf>["query"]>[number]

const toSummary = (row: Row): OfficeSummary => ({
  kind: "office",
  id: row.id,
  officeKind: row.officeKind,
  subject: row.subject,
  status: row.status,
  employee: row.employee,
  sentAt: row.sentAt.toISOString(),
  decidedAt: row.decidedAt?.toISOString() ?? null,
  hasNews: row.hasNews,
  needsIt:
    row.status === "new" || (row.status === "in_progress" && row.isAsking),
})

/** What this person asked for, newest first. */
export async function findOwnOfficeRequests(
  { db, actor, today }: Context,
  limit?: number
): Promise<OfficeSummary[]> {
  if (!actor.employeeId) return []
  const query = requestsOf(db, today)
    .query.where(eq(officeRequests.employeeId, actor.employeeId))
    .orderBy(desc(officeRequests.createdAt))
  const rows = await (limit ? query.limit(limit) : query)
  return rows.map(toSummary)
}

/** New equipment that someone's own team asks for. */
export async function findTeamOfficeRequests(
  { db, actor, today }: Context,
  limit?: number
): Promise<{ toDecide: OfficeSummary[]; decided: OfficeSummary[] }> {
  if (!actor.employeeId) return { toDecide: [], decided: [] }
  const find = (choose: (status: SQL) => SQL | undefined) => {
    const { query, approvers, status } = requestsOf(db, today)
    return query.where(
      and(
        eq(approvers.managerId, actor.employeeId!),
        eq(officeRequests.kind, "equipment"),
        choose(status)
      )
    )
  }
  const toDecide = await find((status) => sql`${status} = 'pending'`).orderBy(
    asc(officeRequests.createdAt)
  )
  const query = find(
    (status) => sql`${status} not in ('pending', 'withdrawn')`
  ).orderBy(desc(officeRequests.createdAt))
  const decided = await (limit ? query.limit(limit) : query)
  return {
    toDecide: toDecide.map(toSummary),
    decided: decided.map(toSummary),
  }
}

const openStatuses: OfficeStatus[] = ["pending", "new", "in_progress"]

/** The oldest first. */
const findOpen = (db: Database, today: string) =>
  requestsOf(db, today)
    .query.where(inArray(officeRequests.status, openStatuses))
    .orderBy(asc(officeRequests.createdAt))

/** For IT: what is open first, and then what was closed. */
export async function listOfficeRequests(
  { db, actor, today }: Context,
  isAll = false
): Promise<OfficeRequests> {
  if (!(await worksForIt(db, actor, today))) throw new Refusal("not_allowed")
  const query = requestsOf(db, today)
    .query.where(notInArray(officeRequests.status, openStatuses))
    .orderBy(desc(officeRequests.createdAt))
  // One more than is shown tells whether there are older ones.
  const closed = await (isAll ? query : query.limit(closedShown + 1))
  const shown = isAll ? closed : closed.slice(0, closedShown)
  return {
    requests: [...(await findOpen(db, today)), ...shown].map(toSummary),
    hasOlder: shown.length < closed.length,
  }
}

/** What IT has to do something about. The caller checks who may know. */
export const findOfficeWork = async (
  db: Database,
  today: string
): Promise<OfficeSummary[]> =>
  (await findOpen(db, today)).map(toSummary).filter(({ needsIt }) => needsIt)

/** What this person may do with a request. Others don't learn about it. */
async function rolesFor({ db, actor, today }: Context, row: Row) {
  const isMine = row.employeeId === actor.employeeId
  const isManager =
    !isMine &&
    actor.employeeId !== null &&
    row.officeKind === "equipment" &&
    row.managerId === actor.employeeId
  const isIt = await worksForIt(db, actor, today)
  if (!isMine && !isManager && !isIt) throw new Refusal("not_found")
  return { isMine, isManager, isIt }
}

async function findOne(db: Database, today: string, id: string): Promise<Row> {
  const [row] = await requestsOf(db, today).query.where(
    eq(officeRequests.id, id)
  )
  if (!row) throw new Refusal("not_found")
  return row
}

export async function getOfficeRequest(
  context: Context,
  id: string
): Promise<OfficeDetails> {
  const { db, today } = context
  const row = await findOne(db, today, id)
  const { isMine, isManager, isIt } = await rolesFor(context, row)

  const given = alias(equipment, "given")
  const [more] = await db
    .select({
      details: officeRequests.details,
      equipment: {
        id: equipment.id,
        name: equipment.name,
        tag: equipment.tag,
      },
      givenEquipment: { id: given.id, name: given.name, tag: given.tag },
    })
    .from(officeRequests)
    .leftJoin(equipment, eq(equipment.id, officeRequests.equipmentId))
    .leftJoin(given, eq(given.id, officeRequests.givenEquipmentId))
    .where(eq(officeRequests.id, id))
  const events = await db
    .select({
      id: officeEvents.id,
      kind: officeEvents.kind,
      at: officeEvents.at,
      by: userName(employees),
      message: officeEvents.message,
    })
    .from(officeEvents)
    .innerJoin(users, eq(users.id, officeEvents.userId))
    .leftJoin(employees, eq(employees.id, users.employeeId))
    .where(eq(officeEvents.requestId, id))
    .orderBy(asc(officeEvents.id))

  const { status, officeKind } = row
  const canHandle = isIt && isWithIt(status)
  return {
    ...toSummary(row),
    ...more,
    isMine,
    events: events.map((event) => ({ ...event, at: event.at.toISOString() })),
    skippedManager:
      officeKind === "equipment" &&
      ["new", "in_progress", "done"].includes(status) &&
      !events.some(({ kind }) => kind === "approved"),
    canApprove: isManager && status === "pending",
    canHandle,
    canGive: canHandle && officeKind === "equipment" && !isMine,
    canWrite:
      isOpen(status) && (isMine || isIt || (isManager && status === "pending")),
  }
}

const isWithIt = (status: OfficeStatus) =>
  status === "new" || status === "in_progress"

/** The person who asked opened it, so the bell stops counting it. */
export async function markOfficeRequestSeen(
  { db, actor }: Context,
  id: string
): Promise<void> {
  if (!actor.employeeId) throw new Refusal("not_found")
  const seen = await db
    .update(officeRequests)
    .set({ seenAt: new Date() })
    .where(
      and(
        eq(officeRequests.id, id),
        eq(officeRequests.employeeId, actor.employeeId)
      )
    )
    .returning({ id: officeRequests.id })
  if (seen.length === 0) throw new Refusal("not_found")
}

export async function sendOfficeRequest(
  { db, actor, today }: Context,
  input: unknown
): Promise<string> {
  const { employeeId } = actor
  if (!employeeId) throw new Refusal("not_allowed")
  const values = parseInput(newRequest, input)
  if (values.equipmentId) {
    // People can only name what they have themselves.
    const [held] = await db
      .select({ id: equipmentHolders.id })
      .from(equipmentHolders)
      .where(
        and(
          eq(equipmentHolders.equipmentId, values.equipmentId),
          eq(equipmentHolders.employeeId, employeeId),
          isNull(equipmentHolders.returnedOn)
        )
      )
    if (!held || values.kind !== "repair") {
      throw new Refusal("invalid", ["equipmentId"])
    }
  }
  return db.transaction(async (tx) => {
    const [{ id }] = await tx
      .insert(officeRequests)
      .values({
        ...values,
        employeeId,
        status: values.kind === "equipment" ? "pending" : "new",
      })
      .returning({ id: officeRequests.id })
    await log(tx, actor, employeeId, "request.sent", logged(id))
    const row = await findOne(tx, today, id)
    await tellWhoAnswersOffice(tx, today, row, "sent", actor)
    return id
  })
}

const logged = (requestId: string) => ({ requestId, field: "office" })

type Change = {
  status?: OfficeStatus
  givenEquipmentId?: string
  event: { kind: OfficeEvent["kind"]; message?: string | null }
  /** Messages are kept on the request itself, and not in the log. */
  action?: string
}

/**
 * Locks the request, so that two people can't answer it at once, and saves
 * what "decide" makes of it.
 */
async function change(
  { db, actor, today }: Context,
  id: string,
  decide: (
    tx: Database,
    row: Row,
    may: Awaited<ReturnType<typeof rolesFor>>
  ) => Change | Promise<Change>
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .select({ id: officeRequests.id })
      .from(officeRequests)
      .where(eq(officeRequests.id, id))
      .for("update")
    const row = await findOne(tx, today, id)
    const may = await rolesFor({ db: tx, actor, today }, row)
    const { event, action, ...values } = await decide(tx, row, may)
    if (values.status) {
      await tx
        .update(officeRequests)
        .set(values)
        .where(eq(officeRequests.id, id))
    }
    await tx
      .insert(officeEvents)
      .values({ requestId: id, userId: actor.userId, ...event })
    if (action) await log(tx, actor, row.employeeId, action, logged(id))
    const changed = { ...row, status: values.status ?? row.status }
    await tellChange(tx, today, actor, changed, event.kind)
  })
}

async function tellChange(
  db: Database,
  today: string,
  actor: Actor,
  row: Row,
  kind: OfficeEvent["kind"]
): Promise<void> {
  const isMine = row.employeeId === actor.employeeId
  await readOffice(db, actor, row.id)
  if (kind !== "message") await settleOffice(db, row.id)
  else if (!isMine) await settleMessages(db, row.id)
  if (kind === "approved" || kind === "reopened") {
    await tellWhoAnswersOffice(db, today, row, kind, actor)
  } else if (kind === "message" && isMine) {
    await tellWhoAnswersOffice(db, today, row, kind, actor)
  } else if (kind === "message" || kind === "done" || kind === "refused") {
    await tellOfficeAnswer(db, today, row, kind, actor)
  } else if (kind === "started") {
    await tellOfficeStarted(db, today, row, actor)
  }
}

/** Once a day, for new equipment that the manager didn't answer yet. */
export async function tellLateOfficeRequests(
  db: Database,
  today: string
): Promise<void> {
  const rows = await requestsOf(db, today).query.where(
    eq(officeRequests.status, "pending")
  )
  await tellMovedOfficeRequests(db, today, rows)
}

/** The manager approves or refuses new equipment, and IT refuses anything. */
export async function decideOfficeRequest(
  context: Context,
  id: string,
  input: unknown
): Promise<void> {
  const decision = parseInput(decisionInput, input)
  await change(context, id, (_, { status }, { isManager, isIt }) => {
    const asManager = isManager && status === "pending"
    if (decision.approve ? !isManager : !isManager && !isIt) {
      throw new Refusal("not_allowed")
    }
    if (!asManager && (decision.approve || !isWithIt(status))) {
      throw new Refusal("already_decided")
    }
    if (decision.approve) {
      return {
        status: "new",
        event: { kind: "approved" },
        action: "request.manager_approved",
      }
    }
    if (!asManager && !isIt) throw new Refusal("already_decided")
    return {
      status: "refused",
      event: { kind: "refused", message: decision.reason },
      action: "request.refused",
    }
  })
}

const requireWithIt = (status: OfficeStatus, isIt: boolean) => {
  if (!isIt) throw new Refusal("not_allowed")
  if (!isWithIt(status)) throw new Refusal("already_decided")
}

export async function startOfficeRequest(
  context: Context,
  id: string
): Promise<void> {
  await change(context, id, (_, { status }, { isIt }) => {
    requireWithIt(status, isIt)
    if (status !== "new") throw new Refusal("already_decided")
    return {
      status: "in_progress",
      event: { kind: "started" },
      action: "office_request.started",
    }
  })
}

export async function finishOfficeRequest(
  context: Context,
  id: string,
  input: unknown
): Promise<void> {
  const { message } = parseInput(doneInput, input)
  await change(context, id, (_, { status }, { isIt }) => {
    requireWithIt(status, isIt)
    return {
      status: "done",
      event: { kind: "done", message },
      action: "office_request.done",
    }
  })
}

/** Gives the person what they asked for, which also finishes the request. */
export async function giveForOfficeRequest(
  context: Context,
  id: string,
  input: unknown
): Promise<void> {
  const { equipmentId, date } = parseInput(givingInput, input)
  await change(context, id, async (tx, row, { isIt }) => {
    requireWithIt(row.status, isIt)
    if (row.officeKind !== "equipment") throw new Refusal("not_allowed")
    await giveTo({ ...context, db: tx }, equipmentId, {
      person: row.employee.code,
      date,
    })
    return {
      status: "done",
      givenEquipmentId: equipmentId,
      event: { kind: "done" },
      action: "office_request.done",
    }
  })
}

export async function writeOnOfficeRequest(
  context: Context,
  id: string,
  input: unknown
): Promise<void> {
  const { message } = parseInput(messageInput, input)
  await change(context, id, (_, { status }, { isMine, isIt }) => {
    // A manager stops when their answer is given.
    if (!isOpen(status) || (!isMine && !isIt && status !== "pending")) {
      throw new Refusal("already_decided")
    }
    return { event: { kind: "message", message } }
  })
}

/** When it turns out that it isn't solved. */
export async function reopenOfficeRequest(
  context: Context,
  id: string,
  input: unknown
): Promise<void> {
  const { message } = parseInput(messageInput, input)
  await change(context, id, (_, { status }, { isMine }) => {
    if (!isMine) throw new Refusal("not_allowed")
    if (status !== "done") throw new Refusal("already_decided")
    return {
      status: "new",
      event: { kind: "reopened", message },
      action: "office_request.reopened",
    }
  })
}

export async function withdrawOfficeRequest(
  context: Context,
  id: string
): Promise<void> {
  await change(context, id, (_, { status }, { isMine }) => {
    if (!isMine) throw new Refusal("not_allowed")
    if (!isOpen(status)) throw new Refusal("already_decided")
    return {
      status: "withdrawn",
      event: { kind: "withdrawn" },
      action: "request.withdrawn",
    }
  })
}
