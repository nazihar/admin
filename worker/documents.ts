import { and, asc, desc, eq, isNotNull, isNull, ne } from "drizzle-orm"
import { z } from "zod"

import { employeeDocuments, employees, files, users } from "../db/schema"
import { canEdit, canView } from "../shared/access"
import {
  documentKinds,
  mostDocuments,
  type EmployeeDocument,
} from "../shared/documents"
import type { OpenedFile, Upload } from "../shared/files"
import type { Actor } from "./actor"
import type { Database } from "./database"
import { log, openRecord, type Context } from "./editing"
import {
  finishFile,
  newFile,
  openFile,
  removeFile,
  restartFile,
  startFile,
  type Files,
} from "./files"
import { isHrPerson } from "./has-role"
import { parseInput } from "./input"
import { Refusal } from "./refusal"
import { userName } from "./user-name"

// Contracts, copies of IDs, certificates and signed letters. HR adds them, or
// the person sends one, which counts when HR accepts it.

const newDocument = z.strictObject({
  kind: z.enum(documentKinds),
  file: newFile,
})

type WithFiles = Context & { files: Files }

/** Neither removed nor still being sent. */
const isThere = and(isNotNull(files.storedAt), isNull(files.removedAt))

/** For a record that the caller has already checked. */
export async function getDocuments(
  db: Database,
  employeeId: string
): Promise<EmployeeDocument[]> {
  const rows = await db
    .select({
      id: files.id,
      kind: employeeDocuments.kind,
      name: files.name,
      type: files.type,
      size: files.size,
      createdAt: files.createdAt,
      addedBy: userName(employees),
      acceptedAt: employeeDocuments.acceptedAt,
    })
    .from(employeeDocuments)
    .innerJoin(files, eq(files.id, employeeDocuments.fileId))
    .innerJoin(users, eq(users.id, files.addedBy))
    .leftJoin(employees, eq(employees.id, users.employeeId))
    .where(and(eq(employeeDocuments.employeeId, employeeId), isThere))
    .orderBy(desc(files.createdAt))
  return rows.map(({ createdAt, acceptedAt, ...document }) => ({
    ...document,
    addedAt: createdAt.toISOString(),
    isWaiting: acceptedAt === null,
  }))
}

/** What the actor can accept: HR everyone's but their own, an admin HR's. */
export async function waitingDocuments(db: Database, actor: Actor) {
  const isHr = actor.roles.includes("hr")
  if (!isHr && !actor.roles.includes("admin")) return []
  return db
    .select({
      id: files.id,
      kind: employeeDocuments.kind,
      employee: { code: employees.code, fullName: employees.fullName },
    })
    .from(employeeDocuments)
    .innerJoin(files, eq(files.id, employeeDocuments.fileId))
    .innerJoin(employees, eq(employees.id, employeeDocuments.employeeId))
    .where(
      and(
        isThere,
        isNull(employeeDocuments.acceptedAt),
        actor.employeeId ? ne(employees.id, actor.employeeId) : undefined,
        isHr ? undefined : isHrPerson(db, employees.id)
      )
    )
    .orderBy(asc(files.createdAt))
}

/** One's own record allows sending documents, and HR's access adding them. */
const maySend: Parameters<typeof openRecord>[3] = (relation, section) =>
  relation === "self" || canEdit(relation, section)

export async function startDocument(
  context: WithFiles,
  input: unknown
): Promise<Upload> {
  return context.db.transaction(async (tx) => {
    const { id: employeeId } = await openRecord(
      tx,
      context,
      ["documents"],
      maySend
    )
    const { kind, file } = parseInput(newDocument, input)
    const others = await tx
      .select({
        id: files.id,
        addedBy: files.addedBy,
        fingerprint: files.fingerprint,
        size: files.size,
        storedAt: files.storedAt,
      })
      .from(employeeDocuments)
      .innerJoin(files, eq(files.id, employeeDocuments.fileId))
      .where(
        and(
          eq(employeeDocuments.employeeId, employeeId),
          isNull(files.removedAt)
        )
      )
    const same = others.filter((one) => one.fingerprint === file.fingerprint)
    if (same.some(({ storedAt }) => storedAt)) {
      throw new Refusal("already_added")
    }
    const failed = same.find(
      (one) =>
        one.addedBy === context.actor.userId &&
        one.storedAt === null &&
        one.size === file.size
    )
    if (failed) {
      await tx
        .update(employeeDocuments)
        .set({ kind })
        .where(eq(employeeDocuments.fileId, failed.id))
      return restartFile(tx, context.files, failed.id, file)
    }
    // Those that were never sent count too, or they could fill the space.
    if (others.length >= mostDocuments) throw new Refusal("too_many_files")

    const upload = await startFile(tx, context.files, context.actor, file)
    const isOwn = employeeId === context.actor.employeeId
    await tx.insert(employeeDocuments).values({
      fileId: upload.id,
      employeeId,
      kind,
      acceptedAt: isOwn ? null : new Date(),
    })
    return upload
  })
}

export async function finishDocument(
  context: WithFiles,
  id: string
): Promise<void> {
  await context.db.transaction(async (tx) => {
    const { employeeId, kind } = await findDocument(tx, context, id, maySend)
    await finishFile(tx, context.files, context.actor, id)
    await refuseSecondCopy(tx, employeeId, id)
    await log(tx, context.actor, employeeId, "document.added", {
      field: kind,
      fileId: id,
    })
  })
}

/** Two people can send the same file at once. */
async function refuseSecondCopy(tx: Database, employeeId: string, id: string) {
  const copies = await tx
    .select({ id: files.id })
    .from(employeeDocuments)
    .innerJoin(files, eq(files.id, employeeDocuments.fileId))
    .where(
      and(
        eq(employeeDocuments.employeeId, employeeId),
        isThere,
        ne(files.id, id),
        eq(
          files.fingerprint,
          tx
            .select({ fingerprint: files.fingerprint })
            .from(files)
            .where(eq(files.id, id))
        )
      )
    )
  if (copies.length > 0) throw new Refusal("already_added")
}

/** Always writes down who looked. */
export async function openDocument(
  context: WithFiles,
  id: string
): Promise<OpenedFile> {
  return context.db.transaction(async (tx) => {
    const { employeeId, kind } = await findDocument(tx, context, id, canView)
    const file = await openFile(tx, context.files, id)
    await log(tx, context.actor, employeeId, "document.opened", {
      field: kind,
      fileId: id,
    })
    return file
  })
}

export async function acceptDocument(
  context: Context,
  id: string
): Promise<void> {
  await context.db.transaction(async (tx) => {
    const document = await findDocument(tx, context, id, canEdit)
    requireThere(document)
    if (document.acceptedAt) throw new Refusal("already_decided")
    await tx
      .update(employeeDocuments)
      .set({ acceptedAt: new Date() })
      .where(eq(employeeDocuments.fileId, id))
    await log(tx, context.actor, document.employeeId, "document.accepted", {
      field: document.kind,
      fileId: id,
    })
  })
}

/** People take back only what HR hasn't accepted yet. */
export async function removeDocument(
  context: Context,
  id: string
): Promise<void> {
  await context.db.transaction(async (tx) => {
    const document = await findDocument(tx, context, id, maySend)
    requireThere(document)
    const isOwn = document.employeeId === context.actor.employeeId
    if (isOwn && document.acceptedAt) throw new Refusal("already_decided")
    await removeFile(tx, id)
    await log(tx, context.actor, document.employeeId, "document.removed", {
      field: document.kind,
      fileId: id,
    })
  })
}

async function findDocument(
  tx: Database,
  context: Context,
  id: string,
  allows: Parameters<typeof openRecord>[3]
) {
  const { id: employeeId } = await openRecord(
    tx,
    context,
    ["documents"],
    allows
  )
  const [document] = await tx
    .select({
      employeeId: employeeDocuments.employeeId,
      kind: employeeDocuments.kind,
      acceptedAt: employeeDocuments.acceptedAt,
      storedAt: files.storedAt,
      removedAt: files.removedAt,
    })
    .from(employeeDocuments)
    .innerJoin(files, eq(files.id, employeeDocuments.fileId))
    .where(
      and(
        eq(employeeDocuments.fileId, id),
        eq(employeeDocuments.employeeId, employeeId)
      )
    )
  if (!document) throw new Refusal("not_found")
  return document
}

function requireThere(file: { storedAt: Date | null; removedAt: Date | null }) {
  if (!file.storedAt || file.removedAt) throw new Refusal("not_found")
}
