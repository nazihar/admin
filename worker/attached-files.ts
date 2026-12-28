import { and, asc, eq, isNull, sql } from "drizzle-orm"

import {
  activityLog,
  attachedFiles,
  employees,
  equipment,
  files,
  notices,
  requests,
  users,
} from "../db/schema"
import { managesEquipment, seesEquipment } from "../shared/access"
import type { ActivityAction } from "../shared/activity"
import {
  mostAttached,
  type AttachedFiles,
  type FilePlace,
  type OpenedFile,
  type Upload,
} from "../shared/files"
import { isClosed } from "../shared/tasks"
import type { Actor } from "./actor"
import { currentJobs } from "./current"
import type { Database } from "./database"
import { hrFor } from "./emails"
import {
  addFile,
  finishFile,
  isThere,
  newFile,
  openFile,
  placeFile,
  removeFile,
  type Files,
} from "./files"
import { parseInput } from "./input"
import { tell } from "./news"
import { getOfficeRequest } from "./office-requests"
import { Refusal } from "./refusal"
import { canDecideAsHr } from "./requests"
import { canComment, findTask } from "./tasks"
import { userName } from "./user-name"

// Files that belong to leave, equipment, a request to IT, a notice or a task.
// Whoever sees one of these also sees its files, except those of leave: a sick
// note is only for the person and HR, not for the manager.

type Context = { db: Database; actor: Actor; today: string }
type WithFiles = Context & { files: Files }

export type Place = { place: FilePlace; id: string }

/** What someone may do with the files of one place. */
type Access = {
  canAdd: boolean
  /** Those they added themselves. */
  canRemoveOwn: boolean
  canRemoveAll: boolean
  /** Whose record the activity log connects it to. */
  employeeId?: string
  /** A sick note is about someone's health. */
  isSensitive?: boolean
  /** What they add now also belongs to the next one of a repeating task. */
  isForNext?: boolean
  /** Tasks have a history of their own, and can be private. */
  isUnlogged?: boolean
}

const columns = {
  leave: attachedFiles.leaveRequestId,
  equipment: attachedFiles.equipmentId,
  office: attachedFiles.officeRequestId,
  notice: attachedFiles.noticeId,
  task: attachedFiles.taskId,
}

/** Refuses with "not found", so nobody learns what they can't see. */
const accessTo: Record<
  FilePlace,
  (context: Context, id: string) => Promise<Access>
> = {
  async leave({ db, actor }, id) {
    const [request] = await db
      .select({ employeeId: requests.employeeId, status: requests.status })
      .from(requests)
      .where(and(eq(requests.id, id), eq(requests.kind, "leave")))
    if (!request) throw new Refusal("not_found")
    const { employeeId, status } = request
    const isMine = employeeId === actor.employeeId
    const isHr = await canDecideAsHr(db, actor, employeeId)
    if (!isMine && !isHr) throw new Refusal("not_found")
    return {
      canAdd: status === "pending" || status === "approved",
      // Once the leave is approved, the note is part of the reason.
      canRemoveOwn: status === "pending",
      canRemoveAll: isHr,
      employeeId,
      isSensitive: true,
    }
  },
  async equipment({ db, actor }, id) {
    const [thing] = await db
      .select({ id: equipment.id })
      .from(equipment)
      .where(eq(equipment.id, id))
    if (!thing || !seesEquipment(actor)) throw new Refusal("not_found")
    const canManage = managesEquipment(actor)
    return {
      canAdd: canManage,
      canRemoveOwn: canManage,
      canRemoveAll: canManage,
    }
  },
  async office(context, id) {
    const { canWrite, canHandle } = await getOfficeRequest(context, id)
    return {
      canAdd: canWrite,
      canRemoveOwn: canWrite,
      canRemoveAll: canHandle,
    }
  },
  async notice({ db, actor }, id) {
    const [notice] = await db
      .select({ id: notices.id })
      .from(notices)
      .where(eq(notices.id, id))
    if (!notice) throw new Refusal("not_found")
    const isHr = actor.roles.includes("hr")
    return { canAdd: isHr, canRemoveOwn: isHr, canRemoveAll: isHr }
  },
  async task(context, id) {
    const { row, roles } = await findTask(context, id)
    const canChange = canComment(roles) && !isClosed(row.status)
    return {
      canAdd: canChange,
      canRemoveOwn: canChange,
      canRemoveAll: canChange && roles.gives,
      // What someone adds to their own work is the result of this one.
      isForNext: roles.isGiver && !roles.isMine,
      isUnlogged: true,
    }
  },
}

const mayRemove = (access: Access, actor: Actor, addedBy: string) =>
  access.canRemoveAll || (access.canRemoveOwn && addedBy === actor.userId)

/** The oldest first. Empty for whoever may not know about them. */
export async function listAttachedFiles(
  context: Context,
  { place, id }: Place
): Promise<AttachedFiles | null> {
  const { db, actor } = context
  let access: Access
  try {
    access = await accessTo[place](context, id)
  } catch (error) {
    // A manager sees the leave, but not that there is a sick note.
    if (error instanceof Refusal) return null
    throw error
  }
  const rows = await db
    .select({
      id: files.id,
      name: files.name,
      type: files.type,
      size: files.size,
      createdAt: files.createdAt,
      userId: files.addedBy,
      addedBy: userName(employees),
    })
    .from(attachedFiles)
    .innerJoin(files, eq(files.id, attachedFiles.fileId))
    .innerJoin(users, eq(users.id, files.addedBy))
    .leftJoin(employees, eq(employees.id, users.employeeId))
    .where(and(eq(columns[place], id), isThere))
    .orderBy(asc(files.createdAt))
  return {
    canAdd: access.canAdd,
    files: rows.map(({ createdAt, userId, ...file }) => ({
      ...file,
      addedAt: createdAt.toISOString(),
      canRemove: mayRemove(access, actor, userId),
    })),
  }
}

export async function startAttachedFile(
  context: WithFiles,
  where: Place,
  input: unknown
): Promise<Upload> {
  return changeIn(context, where, async (tx, access) => {
    if (!access.canAdd) throw new Refusal("not_allowed")
    const file = parseInput(newFile, input)
    const { upload, isNew } = await addFile(
      tx,
      context.files,
      context.actor,
      { others: await allOf(tx, where), most: mostAttached },
      file
    )
    if (isNew) {
      await tx.insert(attachedFiles).values({
        fileId: upload.id,
        leaveRequestId: where.place === "leave" ? where.id : null,
        equipmentId: where.place === "equipment" ? where.id : null,
        officeRequestId: where.place === "office" ? where.id : null,
        noticeId: where.place === "notice" ? where.id : null,
        taskId: where.place === "task" ? where.id : null,
        isForNext: access.isForNext,
      })
    }
    return upload
  })
}

export async function finishAttachedFile(
  context: WithFiles,
  where: Place,
  fileId: string
): Promise<void> {
  await changeIn(context, where, async (tx, access) => {
    if (!access.canAdd) throw new Refusal("not_allowed")
    const others = await allOf(tx, where)
    requireIn(others, fileId)
    await finishFile(tx, context.files, context.actor, fileId, others)
    await write(tx, context, where, access, "file.added")
    if (where.place === "leave") {
      await tellLeaveFile(tx, context, where.id, access.employeeId!)
    }
  })
}

/**
 * HR only. A manager isn't told that there is a sick note, also when nobody else
 * is in HR.
 */
async function tellLeaveFile(
  tx: Database,
  { actor, today }: Context,
  requestId: string,
  employeeId: string
) {
  if (actor.employeeId !== employeeId) return
  const [asked] = await tx
    .select({ id: requests.id })
    .from(requests)
    // Files that come along with new leave are no news of their own.
    .where(
      and(
        eq(requests.id, requestId),
        sql`${requests.createdAt} < now() - interval '10 minutes'`
      )
    )
  if (!asked) return
  const jobs = currentJobs(tx, today)
  const [job] = await tx
    .select({ managerId: jobs.managerId })
    .from(jobs)
    .where(eq(jobs.employeeId, employeeId))
  const isNotManager = job?.managerId
    ? sql`${users.employeeId} is distinct from ${job.managerId}::uuid`
    : undefined
  await tell(
    tx,
    today,
    await hrFor(tx, today, employeeId, isNotManager, false),
    {
      kind: "leave_file_added",
      by: actor.userId,
      text: "added a file to their leave",
      path: `/approvals/${requestId}`,
    }
  )
}

export async function openAttachedFile(
  context: WithFiles,
  where: Place,
  fileId: string
): Promise<OpenedFile> {
  return changeIn(context, where, async (tx, access) => {
    requireIn(await allOf(tx, where), fileId)
    const file = await openFile(tx, context.files, fileId)
    if (access.isSensitive) {
      await write(tx, context, where, access, "file.opened")
    }
    return file
  })
}

export async function removeAttachedFile(
  context: Context,
  where: Place,
  fileId: string
): Promise<void> {
  await changeIn(context, where, async (tx, access) => {
    const file = requireIn(await allOf(tx, where), fileId)
    if (!file.storedAt) throw new Refusal("not_found")
    if (!mayRemove(access, context.actor, file.addedBy)) {
      throw new Refusal("not_allowed")
    }
    await removeFrom(tx, where, fileId)
    await write(tx, context, where, access, "file.removed")
  })
}

/** Before a notice is deleted, so that its files are deleted later too. */
export async function removeFilesOf(tx: Database, where: Place) {
  for (const { id } of await allOf(tx, where)) await removeFrom(tx, where, id)
}

/** The file itself only goes when no other task has it. */
async function removeFrom(
  tx: Database,
  { place, id }: Place,
  fileId: string
): Promise<void> {
  // Two tasks can let go of the same file at once.
  await tx
    .select({ id: files.id })
    .from(files)
    .where(eq(files.id, fileId))
    .for("update")
  const links = await tx
    .select({ taskId: attachedFiles.taskId })
    .from(attachedFiles)
    .where(eq(attachedFiles.fileId, fileId))
  if (links.length > 1) {
    await tx
      .delete(attachedFiles)
      .where(and(eq(attachedFiles.fileId, fileId), eq(columns[place], id)))
  } else {
    await removeFile(tx, fileId)
  }
}

/**
 * The next one of a repeating task gets what its giver added, such as a form
 * to fill in, without storing it again. What the doer added is the result of
 * the last one, and stays there.
 */
export async function shareTaskFiles(
  tx: Database,
  from: string,
  to: string
): Promise<void> {
  const findShared = () =>
    tx
      .select({ fileId: files.id })
      .from(attachedFiles)
      .innerJoin(files, eq(files.id, attachedFiles.fileId))
      .where(
        and(eq(attachedFiles.taskId, from), attachedFiles.isForNext, isThere)
      )
  // Someone may be removing one right now, so it looks again once that is done.
  await findShared().for("update", { of: files })
  const shared = await findShared()
  if (shared.length > 0) {
    await tx
      .insert(attachedFiles)
      .values(
        shared.map(({ fileId }) => ({ fileId, taskId: to, isForNext: true }))
      )
  }
}

/** One change at a time in each place, so the limits can't be passed. */
function changeIn<T>(
  context: Context,
  { place, id }: Place,
  change: (tx: Database, access: Access) => Promise<T>
): Promise<T> {
  return context.db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${id}, 0))`
    )
    return change(tx, await accessTo[place]({ ...context, db: tx }, id))
  })
}

/** Also those that are still being sent. */
const allOf = (tx: Database, { place, id }: Place) =>
  tx
    .select(placeFile)
    .from(attachedFiles)
    .innerJoin(files, eq(files.id, attachedFiles.fileId))
    .where(and(eq(columns[place], id), isNull(files.removedAt)))

function requireIn<T extends { id: string }>(all: T[], fileId: string): T {
  const file = all.find(({ id }) => id === fileId)
  if (!file) throw new Refusal("not_found")
  return file
}

async function write(
  tx: Database,
  { actor }: Context,
  { place, id }: Place,
  { employeeId, isUnlogged }: Access,
  action: ActivityAction
) {
  if (isUnlogged) return
  await tx.insert(activityLog).values({
    actorId: actor.userId,
    action,
    employeeId,
    details: { field: place, id },
  })
}
