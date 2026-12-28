import { and, asc, desc, eq, isNull, ne } from "drizzle-orm"
import { z } from "zod"

import { employeeDocuments, employees, files, users } from "../db/schema"
import { canEdit, canView } from "../shared/access"
import {
  documentKinds,
  mostDocuments,
  type EmployeeDocument,
} from "../shared/documents"
import type { OpenedFile, Upload } from "../shared/files"
import { documentKindLabels } from "../shared/words"
import type { Actor } from "./actor"
import type { Database } from "./database"
import { log, openRecord, type Context } from "./editing"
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
import { isHrPerson } from "./has-role"
import { parseInput } from "./input"
import { settle, tell } from "./news"
import { recordPath } from "./record-news"
import { Refusal } from "./refusal"
import { userName } from "./user-name"

// Contracts, copies of IDs, certificates and signed letters. HR adds them, or
// the person sends one, which counts when HR accepts it.

const newDocument = z.strictObject({
  kind: z.enum(documentKinds),
  file: newFile,
})

type WithFiles = Context & { files: Files }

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
    const { upload, isNew } = await addFile(
      tx,
      context.files,
      context.actor,
      { others: await allOf(tx, employeeId), most: mostDocuments },
      file
    )
    if (isNew) {
      const isOwn = employeeId === context.actor.employeeId
      await tx.insert(employeeDocuments).values({
        fileId: upload.id,
        employeeId,
        kind,
        acceptedAt: isOwn ? null : new Date(),
      })
    } else {
      await tx
        .update(employeeDocuments)
        .set({ kind })
        .where(eq(employeeDocuments.fileId, upload.id))
    }
    return upload
  })
}

export async function finishDocument(
  context: WithFiles,
  id: string
): Promise<void> {
  await context.db.transaction(async (tx) => {
    const { employeeId, kind } = await findDocument(tx, context, id, maySend)
    const others = await allOf(tx, employeeId)
    await finishFile(tx, context.files, context.actor, id, others)
    await log(tx, context.actor, employeeId, "document.added", {
      field: kind,
      fileId: id,
    })
    const isOwn = employeeId === context.actor.employeeId
    await tell(
      tx,
      context.today,
      isOwn
        ? await hrFor(tx, context.today, employeeId, undefined, false)
        : eq(users.employeeId, employeeId),
      {
        kind: isOwn ? "document_sent" : "document_changed",
        by: context.actor.userId,
        text: isOwn ? "sent in a document" : "added a document to your record",
        detail: documentKindLabels[kind],
        path: documentPath(context.code, id),
        ...(isOwn && { status: "pending" }),
      }
    )
  })
}

/** Where a document opens. */
const documentPath = (code: string, id: string) =>
  `${recordPath(code)}/documents/${id}`

/** Also those that are still being sent. */
const allOf = (tx: Database, employeeId: string) =>
  tx
    .select(placeFile)
    .from(employeeDocuments)
    .innerJoin(files, eq(files.id, employeeDocuments.fileId))
    .where(
      and(eq(employeeDocuments.employeeId, employeeId), isNull(files.removedAt))
    )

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
    const path = documentPath(context.code, id)
    await settle(tx, [path])
    await tell(tx, context.today, eq(users.employeeId, document.employeeId), {
      kind: "document_changed",
      by: context.actor.userId,
      text: "accepted your document",
      detail: documentKindLabels[document.kind],
      path,
      status: "approved",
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
    await settle(tx, [documentPath(context.code, id)])
    await tell(tx, context.today, eq(users.employeeId, document.employeeId), {
      kind: "document_changed",
      by: context.actor.userId,
      text: document.acceptedAt
        ? "removed a document from your record"
        : "didn't accept your document",
      detail: documentKindLabels[document.kind],
      path: recordPath(context.code),
      ...(!document.acceptedAt && { status: "refused" }),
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
