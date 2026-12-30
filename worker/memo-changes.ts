import {
  and,
  asc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  notInArray,
  or,
  sql,
} from "drizzle-orm"
import { z } from "zod"

import {
  employees,
  files,
  memoCopies,
  memoEvents,
  memoFiles,
  memoMarks,
  memoNumbers,
  memos,
  memoSteps,
  memoTemplateFiles,
  memoVersions,
  memoViews,
  users,
  wordLinks,
} from "../db/schema"
import {
  mostAttached,
  type NewFile,
  type OpenedFile,
  type Upload,
} from "../shared/files"
import {
  isInPreparation,
  memoKinds,
  longestNote,
  longestRole,
  longestSubject,
  memoNumber,
  mostApprovers,
  mostCopied,
  smallestBox,
  type MemoDraft,
  type MemoEventKind,
  type MemoKind,
} from "../shared/memos"
import { longestPassword } from "../shared/passwords"
import type { AuthService } from "./auth-service"
import { requireAdmin } from "./actor"
import { currentStatuses } from "./current"
import type { Database } from "./database"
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
import { findPeople } from "./find-people"
import { parseInput } from "./input"
import {
  memoPath,
  tellMemoAnswer,
  tellMemoCopied,
  tellMemoPaper,
  tellMemoSigned,
  tellMemoTurn,
  tellMemoWithdrawn,
} from "./memo-emails"
import { findMemo, type Context, type FoundMemo } from "./memos"
import { readPaths } from "./news"
import { Refusal } from "./refusal"
import { confirmPassword } from "./sign-in"
import { currentSignature, readSignature } from "./signatures"

// What people do with a memo. Every change locks it, so that two at the same
// time never both happen. See worker/memos.ts for who sees one.

type WithFiles = Context & { files: Files }
type WithAuth = Context & { auth: AuthService }

export const share = z.number().min(0).max(1)

const boxInput = z
  .strictObject({
    page: z.number().int().positive().max(1000),
    x: share,
    y: share,
    width: share.min(smallestBox.width),
    height: share.min(smallestBox.height),
  })
  // A hair over the edge is only rounding.
  .refine(({ x, width }) => x + width <= 1.001, { path: ["x"] })
  .refine(({ y, height }) => y + height <= 1.001, { path: ["y"] })

const roleInput = z.string().trim().min(1).max(longestRole)
const noteInput = z
  .string()
  .trim()
  .max(longestNote)
  .transform((text) => text || null)
  .nullable()
const codeInput = z.string().min(1).max(20)

const draftInput = z.strictObject({
  kind: z.enum(memoKinds).default("sign"),
  // Only publishing needs one.
  subject: z.string().trim().max(longestSubject),
  note: noteInput,
  role: roleInput,
  box: boxInput.nullable(),
  approvers: z
    .array(
      z.strictObject({
        person: codeInput,
        role: roleInput,
        box: boxInput.nullable(),
      })
    )
    .max(mostApprovers),
  copied: z.array(codeInput).max(mostCopied),
}) satisfies z.ZodType<MemoDraft, unknown>

const noBox = { page: null, x: null, y: null, width: null, height: null }

/** The IDs of people who can sign, by their employee ID. */
async function findSigners(
  tx: Database,
  today: string,
  codes: string[],
  field: string
): Promise<Map<string, string>> {
  if (codes.length === 0) return new Map()
  const statuses = currentStatuses(tx, today)
  const people = await tx
    .select({ id: employees.id, code: employees.code })
    .from(employees)
    .innerJoin(users, eq(users.employeeId, employees.id))
    .innerJoin(statuses, eq(statuses.employeeId, employees.id))
    .where(
      and(
        inArray(employees.code, codes),
        isNull(users.disabledAt),
        ne(statuses.status, "left")
      )
    )
  const found = new Map(people.map(({ id, code }) => [code, id]))
  if (codes.some((code) => !found.has(code)) || found.size !== codes.length) {
    throw new Refusal("invalid", [field])
  }
  return found
}

/** With the memo locked, so that changes to it take turns. */
export const change = <T>(
  context: Context,
  id: string,
  work: (tx: Database, found: FoundMemo) => Promise<T>
): Promise<T> =>
  context.db.transaction(async (tx) => {
    const found = await findMemo({ ...context, db: tx }, id, { isLocked: true })
    if (found.memo.isTemplate) requireAdmin(context.actor)
    return work(tx, found)
  })

/** The version that this person prepares. */
export function requireDraft({ draft, memo }: FoundMemo) {
  if (!draft || !isInPreparation(memo.status)) throw new Refusal("not_allowed")
  return draft
}

export const write = (
  tx: Database,
  { actor }: Pick<Context, "actor">,
  event: Omit<typeof memoEvents.$inferInsert, "userId" | "kind"> & {
    kind: MemoEventKind
  }
) => tx.insert(memoEvents).values({ ...event, userId: actor.userId })

const nameOf = async (tx: Database, employeeId: string) => {
  const [{ name }] = await tx
    .select({ name: employees.fullName })
    .from(employees)
    .where(eq(employees.id, employeeId))
  return name
}

/** Starts a memo that only its initiator sees. */
export async function addMemo(
  context: Context,
  input: unknown,
  /** For a new template. Runs first, in the same transaction. */
  checkTemplate?: (tx: Database) => Promise<void>
): Promise<string> {
  const isTemplate = checkTemplate !== undefined
  const { employeeId } = context.actor
  if (!employeeId) throw new Refusal("not_allowed")
  const draft = parseInput(draftInput, input)
  return context.db.transaction(async (tx) => {
    await checkTemplate?.(tx)
    const [{ id }] = await tx
      .insert(memos)
      .values({ subject: draft.subject, initiatorId: employeeId, isTemplate })
      .returning({ id: memos.id })
    const [{ versionId }] = await tx
      .insert(memoVersions)
      .values({ memoId: id, version: 1, subject: draft.subject })
      .returning({ versionId: memoVersions.id })
    await fillIn(
      tx,
      context,
      { id, versionId, initiatorId: employeeId, isTemplate },
      draft
    )
    return id
  })
}

export const saveMemoDraft = (
  context: Context,
  id: string,
  input: unknown
): Promise<void> =>
  change(context, id, async (tx, found) => {
    const { id: versionId } = requireDraft(found)
    const { initiatorId, isTemplate, status } = found.memo
    const draft = parseInput(draftInput, input)
    await fillIn(tx, context, { id, versionId, initiatorId, isTemplate }, draft)
    await tx
      .update(memos)
      .set({
        changedAt: new Date(),
        // Others go on seeing the last one until the next is published.
        ...(status === "draft" && { subject: draft.subject }),
      })
      .where(eq(memos.id, id))
  })

async function fillIn(
  tx: Database,
  { today }: Context,
  memo: {
    id: string
    versionId: string
    initiatorId: string
    isTemplate: boolean
  },
  { kind, subject, note, role, box, approvers, copied }: MemoDraft
) {
  // Nobody signs on the pages of the other kinds.
  const placeOf = (place: MemoDraft["box"]) =>
    (kind === "sign" ? place : null) ?? noBox
  const { versionId, initiatorId } = memo
  const before = await tx
    .select({ id: employees.id, code: employees.code })
    .from(memoSteps)
    .innerJoin(employees, eq(employees.id, memoSteps.employeeId))
    .where(and(eq(memoSteps.versionId, versionId), gt(memoSteps.position, 0)))
  // Someone who left stays until the writer chooses somebody else. Publishing
  // checks everyone again.
  const known = new Map(before.map(({ id, code }) => [code, id]))
  const codes = approvers.map(({ person }) => person)
  if (new Set(codes).size !== codes.length) {
    throw new Refusal("invalid", ["approvers"])
  }
  const added = codes.filter((code) => !known.has(code))
  const signers = new Map([
    ...known,
    ...(await findSigners(tx, today, added, "approvers")),
  ])
  // Whoever makes a template is not the one who writes the memos.
  if (
    !memo.isTemplate &&
    codes.some((code) => signers.get(code) === initiatorId)
  ) {
    throw new Refusal("invalid", ["approvers"])
  }
  await tx
    .update(memoVersions)
    .set({ kind, subject, note })
    .where(eq(memoVersions.id, versionId))
  await tx.delete(memoSteps).where(eq(memoSteps.versionId, versionId))
  await tx.insert(memoSteps).values([
    {
      versionId,
      position: 0,
      employeeId: initiatorId,
      role,
      ...placeOf(box),
    },
    ...approvers.map((approver, index) => ({
      versionId,
      position: index + 1,
      employeeId: signers.get(approver.person)!,
      role: approver.role,
      ...placeOf(approver.box),
    })),
  ])
  await saveCopies(tx, today, memo.id, copied)
}

async function saveCopies(
  tx: Database,
  today: string,
  memoId: string,
  codes: string[]
) {
  const before = await tx
    .select({ id: employees.id, code: employees.code })
    .from(memoCopies)
    .innerJoin(employees, eq(employees.id, memoCopies.employeeId))
    .where(eq(memoCopies.memoId, memoId))
  // Someone who left meanwhile can stay on the list.
  const known = new Map(before.map(({ id, code }) => [code, id]))
  const added = await findPeople(
    tx,
    codes.filter((code) => !known.has(code)),
    today,
    "copied"
  )
  const ids = [
    ...new Set([...codes.flatMap((code) => known.get(code) ?? []), ...added]),
  ]
  await tx
    .delete(memoCopies)
    .where(
      and(
        eq(memoCopies.memoId, memoId),
        ids.length > 0 ? notInArray(memoCopies.employeeId, ids) : undefined
      )
    )
  if (ids.length > 0) {
    await tx
      .insert(memoCopies)
      .values(ids.map((employeeId) => ({ memoId, employeeId })))
      .onConflictDoNothing()
  }
  return before.map((person) => person.id)
}

const copiedInput = z.strictObject({
  copied: z.array(codeInput).max(mostCopied),
})

/** Also after it is approved, when someone was forgotten. */
export const changeMemoCopies = (
  context: Context,
  id: string,
  input: unknown
): Promise<void> =>
  change(context, id, async (tx, { isInitiator, memo }) => {
    if (!isInitiator || memo.status === "cancelled") {
      throw new Refusal("not_allowed")
    }
    const { copied } = parseInput(copiedInput, input)
    const before = await saveCopies(tx, context.today, id, copied)
    if (memo.status === "approved") {
      await tellMemoCopied(tx, context.today, memo, before)
    }
  })

// Files. The Word file and the PDF take the place of the last ones, once they
// are there completely.

export const memoFileKinds = ["word", "pdf", "attachment"] as const
export type MemoFileKind = (typeof memoFileKinds)[number]

const pdfInput = z.looseObject({ pages: z.number().int().positive().max(1000) })

const typeFor: Partial<Record<MemoFileKind, NewFile["type"]>> = {
  word: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pdf: "application/pdf",
}

/** Also those that are still being sent. */
export const filesOf = (tx: Database, versionId: string) =>
  tx
    .select({ ...placeFile, kind: memoFiles.kind })
    .from(memoFiles)
    .innerJoin(files, eq(files.id, memoFiles.fileId))
    .where(and(eq(memoFiles.versionId, versionId), isNull(files.removedAt)))

export const startMemoFile = (
  context: WithFiles,
  id: string,
  kind: MemoFileKind,
  input: unknown
): Promise<Upload> =>
  change(context, id, async (tx, found) => {
    const { id: versionId } = requireDraft(found)
    let pages: number | null = null
    let about = input
    if (kind === "pdf") {
      const { pages: counted, ...rest } = parseInput(pdfInput, input)
      pages = counted
      about = rest
    }
    const file = parseInput(newFile, about)
    if (typeFor[kind] && file.type !== typeFor[kind]) {
      throw new Refusal("invalid", [kind])
    }
    // Word still has the text from before, and would save it over this one.
    if (kind === "word") {
      await tx.delete(wordLinks).where(eq(wordLinks.versionId, versionId))
    }
    const others = (await filesOf(tx, versionId)).filter(
      (one) =>
        one.kind === kind &&
        // The one that is there gets replaced, so it doesn't count.
        (kind === "attachment" || one.storedAt === null)
    )
    const { upload, isNew } = await addFile(
      tx,
      context.files,
      context.actor,
      { others, most: mostAttached },
      file
    )
    if (isNew) {
      await tx
        .insert(memoFiles)
        .values({ versionId, fileId: upload.id, kind, pages })
    }
    return upload
  })

/** For a PDF: the Word file that it was made from. */
const finishInput = z.strictObject({ word: z.uuid().optional() }).nullable()

export const finishMemoFile = (
  context: WithFiles,
  id: string,
  kind: MemoFileKind,
  fileId: string,
  input: unknown = null
): Promise<void> =>
  change(context, id, async (tx, found) => {
    const { id: versionId } = requireDraft(found)
    const { word } = parseInput(finishInput, input) ?? {}
    const all = await filesOf(tx, versionId)
    // Someone may have saved it in Word again while this PDF was made.
    if (
      kind === "pdf" &&
      word &&
      !all.some((one) => one.id === word && one.kind === "word")
    ) {
      throw new Refusal("record_changed")
    }
    if (!all.some((one) => one.id === fileId && one.kind === kind)) {
      throw new Refusal("not_found")
    }
    const others = all.filter((one) => one.kind === kind)
    await finishFile(
      tx,
      context.files,
      context.actor,
      fileId,
      kind === "attachment" ? others : []
    )
    if (kind === "attachment") return
    await dropReplaced(tx, versionId, kind, fileId)
  })

/** A version has one of each. The PDF of another Word file isn't of this one. */
export async function dropReplaced(
  tx: Database,
  versionId: string,
  kind: "word" | "pdf",
  fileId: string
): Promise<string[]> {
  const replaced = (await filesOf(tx, versionId)).filter(
    (one) =>
      one.id !== fileId &&
      (one.kind === kind || (kind === "word" && one.kind === "pdf"))
  )
  for (const one of replaced) await dropFile(tx, versionId, one.id)
  return replaced.map(({ id }) => id)
}

export const removeMemoAttachment = (
  context: Context,
  id: string,
  fileId: string
): Promise<void> =>
  change(context, id, async (tx, found) => {
    const { id: versionId } = requireDraft(found)
    const all = await filesOf(tx, versionId)
    if (!all.some((one) => one.id === fileId && one.kind === "attachment")) {
      throw new Refusal("not_found")
    }
    await dropFile(tx, versionId, fileId)
  })

const isOlder = (at: typeof files.createdAt, hours: number) =>
  lt(at, new Date(Date.now() - hours * 60 * 60 * 1000))

/**
 * What someone started to add as signed on paper, and didn't finish. Pages can
 * come over several days, so those that arrived wait longer.
 */
export async function dropNewPaper(
  tx: Database,
  versionId: string,
  { onlyGivenUp = false } = {}
) {
  const rows = await tx
    .select({ id: files.id })
    .from(memoFiles)
    .innerJoin(files, eq(files.id, memoFiles.fileId))
    .where(
      and(
        eq(memoFiles.versionId, versionId),
        eq(memoFiles.kind, "new_paper"),
        onlyGivenUp
          ? or(
              and(isNull(files.storedAt), isOlder(files.createdAt, 1)),
              isOlder(files.createdAt, 7 * 24)
            )
          : undefined
      )
    )
    .orderBy(asc(files.id))
  for (const { id } of rows) await dropFile(tx, versionId, id)
}

/** The file itself only goes when no other version has it. */
export async function dropFile(
  tx: Database,
  versionId: string,
  fileId: string
) {
  await tx
    .delete(memoFiles)
    .where(
      and(eq(memoFiles.versionId, versionId), eq(memoFiles.fileId, fileId))
    )
  await dropFileIfUnused(tx, fileId)
}

/**
 * Memos and templates share files. Whoever adds or removes the last link locks
 * the file first, so that a file never goes while another memo starts with it.
 */
export async function lockFiles(
  tx: Database,
  ids: string[]
): Promise<Set<string>> {
  if (ids.length === 0) return new Set()
  const there = await tx
    .select({ id: files.id })
    .from(files)
    .where(and(inArray(files.id, ids), isNull(files.removedAt)))
    .orderBy(asc(files.id))
    .for("update")
  return new Set(there.map(({ id }) => id))
}

export async function dropFileIfUnused(tx: Database, fileId: string) {
  await lockFiles(tx, [fileId])
  const links =
    (await tx.$count(memoFiles, eq(memoFiles.fileId, fileId))) +
    (await tx.$count(memoTemplateFiles, eq(memoTemplateFiles.fileId, fileId)))
  if (links === 0) await removeFile(tx, fileId)
}

export async function openMemoFile(
  context: WithFiles,
  id: string,
  fileId: string
): Promise<OpenedFile> {
  const { versions, isInitiator } = await findMemo(context, id)
  const [file] = await context.db
    .select({ kind: memoFiles.kind })
    .from(memoFiles)
    .where(
      and(
        eq(memoFiles.fileId, fileId),
        inArray(
          memoFiles.versionId,
          versions.map((version) => version.id)
        )
      )
    )
    .limit(1)
  if (
    !file ||
    file.kind === "new_paper" ||
    (file.kind === "word" && !isInitiator)
  ) {
    throw new Refusal("not_found")
  }
  return openFile(context.db, context.files, fileId)
}

/** A draft that was never published leaves nothing behind. */
export const deleteMemoDraft = (context: Context, id: string): Promise<void> =>
  change(context, id, async (tx, { memo, draft }) => {
    if (memo.status !== "draft" || !draft) throw new Refusal("not_allowed")
    await deleteDraft(tx, id)
  })

/** For a memo that is locked, and was never published. */
export async function deleteDraft(tx: Database, id: string) {
  const versions = await tx
    .select({ id: memoVersions.id })
    .from(memoVersions)
    .where(eq(memoVersions.memoId, id))
  for (const version of versions) await dropVersion(tx, version.id)
  await tx.delete(memos).where(eq(memos.id, id))
}

async function dropVersion(tx: Database, versionId: string) {
  const own = await filesOf(tx, versionId)
  await lockFiles(
    tx,
    own.map(({ id }) => id)
  )
  for (const { id } of own) await dropFile(tx, versionId, id)
  await tx.delete(memoVersions).where(eq(memoVersions.id, versionId))
}

const publishInput = z.strictObject({
  /** Only when it takes a signature. */
  password: z.string().min(1).max(longestPassword).optional(),
})

/** Publishes a version, with the initiator's own signature if it needs any. */
export async function publishMemo(
  context: WithAuth,
  id: string,
  input: unknown
): Promise<void> {
  const { password } = parseInput(publishInput, input)
  // Before the password, so that a memo that isn't ready costs no try.
  const { draft: before } = await checkDraft(
    context.db,
    context,
    await findMemo(context, id)
  )
  if (before.kind === "sign") {
    if (!password) throw new Refusal("invalid", ["password"])
    await confirmPassword(context, context.actor, password)
  }
  await change(context, id, async (tx, found) => {
    const { draft, fingerprint, signature, first } = await checkDraft(
      tx,
      context,
      found
    )
    // It needs a password now, which nobody checked.
    if (draft.kind !== before.kind) throw new Refusal("already_decided")
    const { memo } = found
    const now = new Date()
    const number = memo.number ?? (await nextNumber(tx, context.today))
    await tx
      .update(memos)
      .set({
        number,
        subject: draft.subject,
        status: "waiting",
        changedAt: now,
      })
      .where(eq(memos.id, id))
    await tx
      .update(memoVersions)
      .set({ publishedAt: now })
      .where(eq(memoVersions.id, draft.id))
    await tx
      .update(memoSteps)
      .set({
        signedAt: now,
        signatureId: signature?.id,
        signedFingerprint: fingerprint,
      })
      .where(and(eq(memoSteps.versionId, draft.id), eq(memoSteps.position, 0)))
    // What was never sent completely is cleaned up at night.
    await tx
      .delete(memoFiles)
      .where(
        and(
          eq(memoFiles.versionId, draft.id),
          inArray(
            memoFiles.fileId,
            tx
              .select({ id: files.id })
              .from(files)
              .where(isNull(files.storedAt))
          )
        )
      )
    await write(tx, context, {
      memoId: id,
      versionId: draft.id,
      kind: "published",
      message: draft.note,
    })
    await tellMemoTurn(
      tx,
      context.today,
      {
        id,
        initiatorId: memo.initiatorId,
        initiator: await nameOf(tx, memo.initiatorId),
        subject: draft.subject,
      },
      draft.kind,
      first.employeeId
    )
  })
}

/** Says everything that is still missing at once. */
async function checkDraft(tx: Database, context: Context, found: FoundMemo) {
  const draft = requireDraft(found)
  // Only a memo gets a number and signatures.
  if (found.memo.isTemplate) throw new Refusal("not_allowed")
  const { missing, pdf, approvers } = await checkContent(
    tx,
    context,
    found,
    draft
  )
  const signature =
    draft.kind === "sign"
      ? await currentSignature(tx, found.memo.initiatorId)
      : null
  if (draft.kind === "sign" && !signature) missing.push("signature")
  if (!pdf || missing.length > 0) {
    throw new Refusal("invalid", missing)
  }
  return {
    draft,
    signature,
    fingerprint: pdf.fingerprint,
    first: approvers[0],
  }
}

/** What a memo needs before it is signed, and a template before it is saved. */
export async function checkContent(
  tx: Database,
  { today }: Context,
  found: FoundMemo,
  draft: {
    id: string
    kind: MemoKind
    subject: string
    version: number
    note: string | null
  }
) {
  const missing: string[] = []
  if (!draft.subject) missing.push("subject")
  const steps = found.steps.filter(({ versionId }) => versionId === draft.id)
  const approvers = steps.slice(1)
  const there = await tx
    .select({
      kind: memoFiles.kind,
      pages: memoFiles.pages,
      fingerprint: files.fingerprint,
    })
    .from(memoFiles)
    .innerJoin(files, eq(files.id, memoFiles.fileId))
    .where(and(eq(memoFiles.versionId, draft.id), isThere))
  const pdf = there.find(({ kind }) => kind === "pdf")
  if (!there.some(({ kind }) => kind === "word")) missing.push("word")
  if (!pdf) missing.push("pdf")
  if (draft.version > 1 && !draft.note) missing.push("note")
  if (
    draft.kind === "sign" &&
    pdf &&
    steps.some(({ page }) => page === null || page > (pdf.pages ?? 0))
  ) {
    missing.push("boxes")
  }
  const statuses = currentStatuses(tx, today)
  const able = await tx
    .select({ id: users.employeeId })
    .from(users)
    .innerJoin(statuses, eq(statuses.employeeId, users.employeeId))
    .where(
      and(
        inArray(
          users.employeeId,
          approvers.map(({ employeeId }) => employeeId)
        ),
        isNull(users.disabledAt),
        ne(statuses.status, "left")
      )
    )
  if (approvers.length === 0 || able.length !== approvers.length) {
    missing.push("approvers")
  }
  return { missing, pdf, approvers }
}

/** Counted for each year of the office, and never given twice. */
async function nextNumber(tx: Database, today: string): Promise<string> {
  const year = Number(today.slice(0, 4))
  const [{ last }] = await tx
    .insert(memoNumbers)
    .values({ year, last: 1 })
    .onConflictDoUpdate({
      target: memoNumbers.year,
      set: { last: sql`${memoNumbers.last} + 1` },
    })
    .returning({ last: memoNumbers.last })
  return memoNumber(year, last)
}

/** Refuses unless it is this person's turn, for the version they read. */
function requireTurn(
  { next, latest, memo }: FoundMemo,
  { actor }: Context,
  version: string
) {
  if (memo.status !== "waiting" || !next || latest?.id !== version) {
    throw new Refusal("already_decided")
  }
  if (next.employeeId !== actor.employeeId) throw new Refusal("not_allowed")
  return next
}

const signInput = z.strictObject({
  version: z.uuid(),
  password: z.string().min(1).max(longestPassword),
})

export async function signMemo(
  context: WithAuth,
  id: string,
  input: unknown
): Promise<void> {
  const { version, password } = parseInput(signInput, input)
  const found = await findMemo(context, id)
  requireTurn(found, context, version)
  if (found.latest?.kind !== "sign") throw new Refusal("not_allowed")
  const own = await currentSignature(context.db, context.actor.employeeId!)
  if (!own) throw new Refusal("invalid", ["signature"])
  await confirmPassword(context, context.actor, password)

  await change(context, id, async (tx, found) => {
    const step = requireTurn(found, context, version)
    // It may have changed while the password was checked.
    const signature = await currentSignature(tx, step.employeeId)
    if (!signature) throw new Refusal("invalid", ["signature"])
    await answerStep(tx, context, found, step, signature.id)
  })
}

const approveInput = z.strictObject({ version: z.uuid() })

/** For a memo that nobody signs in the app. */
export const approveMemo = (
  context: Context,
  id: string,
  input: unknown
): Promise<void> =>
  change(context, id, async (tx, found) => {
    const { version } = parseInput(approveInput, input)
    const step = requireTurn(found, context, version)
    if (found.latest?.kind === "sign") throw new Refusal("not_allowed")
    await answerStep(tx, context, found, step, null)
  })

/** Then it is the next one's turn, or the memo goes on after the last. */
async function answerStep(
  tx: Database,
  context: Context,
  { memo, steps, latest }: FoundMemo,
  step: FoundMemo["steps"][number],
  signatureId: string | null
) {
  const { id } = memo
  const { id: version, kind } = latest!
  const [pdf] = await tx
    .select({ fingerprint: files.fingerprint })
    .from(memoFiles)
    .innerJoin(files, eq(files.id, memoFiles.fileId))
    .where(and(eq(memoFiles.versionId, version), eq(memoFiles.kind, "pdf")))
  const now = new Date()
  await tx
    .update(memoSteps)
    .set({
      signedAt: now,
      signatureId,
      signedFingerprint: pdf.fingerprint,
    })
    .where(eq(memoSteps.id, step.id))
  await write(tx, context, {
    memoId: id,
    versionId: version,
    kind: kind === "sign" ? "signed" : "approved",
  })

  const following = steps.find(
    ({ versionId, position }) =>
      versionId === version && position === step.position + 1
  )
  if (following) {
    await tx.update(memos).set({ changedAt: now }).where(eq(memos.id, id))
    await tellMemoTurn(
      tx,
      context.today,
      { ...memo, initiator: await nameOf(tx, memo.initiatorId) },
      kind,
      following.employeeId
    )
    await tellMemoSigned(tx, context.today, memo, kind, context.actor)
  } else if (kind === "paper") {
    await tx
      .update(memos)
      .set({ status: "paper", changedAt: now })
      .where(eq(memos.id, id))
    await tellMemoPaper(tx, context.today, memo, context.actor)
  } else {
    await end(tx, id, version, "approved")
    await tellMemoAnswer(
      tx,
      context.today,
      memo,
      kind === "sign" ? "signed" : "approved",
      context.actor
    )
    await tellMemoCopied(tx, context.today, memo)
  }
}

export async function end(
  tx: Database,
  id: string,
  versionId: string,
  outcome: "approved" | "returned" | "taken_back" | "cancelled"
) {
  await tx
    .update(memos)
    .set({ status: outcome, changedAt: new Date() })
    .where(eq(memos.id, id))
  await tx
    .update(memoVersions)
    .set({ outcome })
    .where(and(eq(memoVersions.id, versionId), isNull(memoVersions.outcome)))
}

const returnInput = z.strictObject({
  version: z.uuid(),
  reason: noteInput,
})

export const returnMemo = (
  context: Context,
  id: string,
  input: unknown
): Promise<void> =>
  change(context, id, async (tx, found) => {
    const { version, reason } = parseInput(returnInput, input)
    const step = requireTurn(found, context, version)
    if (!reason && !(await hasOpenComment(tx, context, version))) {
      throw new Refusal("invalid", ["reason"])
    }
    await tx
      .update(memoSteps)
      .set({ returnedAt: new Date(), reason })
      .where(eq(memoSteps.id, step.id))
    await end(tx, id, version, "returned")
    await write(tx, context, {
      memoId: id,
      versionId: version,
      kind: "returned",
      message: reason,
    })
    await startNextVersion(tx, found.memo, found.latest!)
    await tellMemoAnswer(
      tx,
      context.today,
      found.memo,
      "returned",
      context.actor
    )
  })

/** Whether this person's own comments can say why a version goes back. */
const hasOpenComment = async (
  tx: Database,
  { actor }: Context,
  version: string
) =>
  (await tx.$count(
    memoMarks,
    and(
      eq(memoMarks.versionId, version),
      eq(memoMarks.userId, actor.userId),
      isNotNull(memoMarks.sharedAt),
      isNotNull(memoMarks.text),
      isNull(memoMarks.resolvedAt)
    )
  )) > 0

/** Whoever has to do something with it now. */
const concernedBy = ({ memo, latest, steps, next }: FoundMemo): string[] =>
  memo.status === "paper"
    ? steps
        .filter(
          ({ versionId, position }) => versionId === latest?.id && position > 0
        )
        .map(({ employeeId }) => employeeId)
    : next
      ? [next.employeeId]
      : []

/**
 * Until the first approver has answered. And while it is signed on paper,
 * such as when someone finds a mistake in what was printed.
 */
export const takeBackMemo = (context: Context, id: string): Promise<void> =>
  change(context, id, async (tx, found) => {
    const { memo, latest, next, isInitiator } = found
    if (!isInitiator) throw new Refusal("not_allowed")
    const isWithdrawable =
      memo.status === "paper" ||
      (memo.status === "waiting" && next?.position === 1)
    if (!latest || !isWithdrawable) {
      throw new Refusal("already_decided")
    }
    await end(tx, id, latest.id, "taken_back")
    await write(tx, context, {
      memoId: id,
      versionId: latest.id,
      kind: "taken_back",
    })
    await tellMemoWithdrawn(
      tx,
      context.today,
      memo,
      "taken_back",
      context.actor,
      concernedBy(found)
    )
    await dropNewPaper(tx, latest.id)
    await startNextVersion(tx, found.memo, found.latest!)
  })

/** Prepared with the same people, places and files as the last one. */
export async function startNextVersion(
  tx: Database,
  memo: { id: string; initiatorId: string },
  latest: { id: string; version: number; subject: string; kind: MemoKind }
) {
  const { id: from, version, subject, kind } = latest
  const [{ id: to }] = await tx
    .insert(memoVersions)
    .values({ memoId: memo.id, version: version + 1, subject, kind })
    .returning({ id: memoVersions.id })
  const steps = await tx
    .select({
      position: memoSteps.position,
      employeeId: memoSteps.employeeId,
      role: memoSteps.role,
      page: memoSteps.page,
      x: memoSteps.x,
      y: memoSteps.y,
      width: memoSteps.width,
      height: memoSteps.height,
    })
    .from(memoSteps)
    .where(eq(memoSteps.versionId, from))
    .orderBy(asc(memoSteps.position))
  await tx.insert(memoSteps).values(
    steps
      // It may belong to someone else since then, who can't approve it too.
      .filter(
        ({ position, employeeId }) =>
          position === 0 || employeeId !== memo.initiatorId
      )
      .map((step, position) => ({
        ...step,
        position,
        employeeId: position === 0 ? memo.initiatorId : step.employeeId,
        versionId: to,
      }))
  )
  const kept = await tx
    .select()
    .from(memoFiles)
    .where(
      and(
        eq(memoFiles.versionId, from),
        notInArray(memoFiles.kind, ["paper", "new_paper"])
      )
    )
  await tx
    .insert(memoFiles)
    .values(kept.map((file) => ({ ...file, versionId: to })))
}

const cancelInput = z.strictObject({ reason: noteInput })

/** It stays in the list, with its number and history. */
export const cancelMemo = (
  context: Context,
  id: string,
  input: unknown
): Promise<void> =>
  change(context, id, async (tx, found) => {
    const { memo, latest, draft, isInitiator } = found
    if (!isInitiator) throw new Refusal("not_allowed")
    const isOpen =
      memo.status === "waiting" ||
      memo.status === "paper" ||
      isInPreparation(memo.status)
    if (!isOpen || !latest) throw new Refusal("already_decided")
    const { reason } = parseInput(cancelInput, input)
    if (draft) await dropVersion(tx, draft.id)
    await dropNewPaper(tx, latest.id)
    await end(tx, id, latest.id, "cancelled")
    await write(tx, context, {
      memoId: id,
      versionId: latest.id,
      kind: "cancelled",
      message: reason,
    })
    await tellMemoWithdrawn(
      tx,
      context.today,
      memo,
      "cancelled",
      context.actor,
      concernedBy(found)
    )
  })

const replaceInput = z.strictObject({
  step: z.uuid(),
  person: codeInput,
  reason: z.string().trim().min(1).max(longestNote),
})

/** Someone else signs instead, in the same place, with their own signature. */
export const replaceApprover = (
  context: Context,
  id: string,
  input: unknown
): Promise<void> =>
  change(context, id, async (tx, found) => {
    const { memo, latest, steps, next, isInitiator } = found
    if (!isInitiator) throw new Refusal("not_allowed")
    const { step: stepId, person, reason } = parseInput(replaceInput, input)
    const ofLatest = steps.filter(({ versionId }) => versionId === latest?.id)
    const step = ofLatest.find((one) => one.id === stepId)
    if (memo.status !== "waiting" || !step || step.signedAt) {
      throw new Refusal("already_decided")
    }
    const signers = await findSigners(tx, context.today, [person], "person")
    const toId = signers.get(person)!
    if (ofLatest.some(({ employeeId }) => employeeId === toId)) {
      throw new Refusal("invalid", ["person"])
    }
    await tx
      .update(memoSteps)
      .set({ employeeId: toId })
      .where(eq(memoSteps.id, step.id))
    await write(tx, context, {
      memoId: id,
      versionId: step.versionId,
      kind: "replaced",
      message: reason,
      fromId: step.employeeId,
      toId,
    })
    if (step.id === next?.id) {
      await tellMemoTurn(
        tx,
        context.today,
        { ...memo, initiator: await nameOf(tx, memo.initiatorId) },
        latest!.kind,
        toId
      )
    }
  })

const seenInput = z.strictObject({ until: z.iso.datetime() })

/** The first time is part of the history of each version. */
export const markMemoSeen = (
  context: Context,
  id: string,
  input: unknown
): Promise<void> =>
  change(context, id, async (tx, { latest, isInitiator }) => {
    const { until } = parseInput(seenInput, input)
    const { userId } = context.actor
    await readPaths({ db: tx, actor: context.actor }, [memoPath(id)])
    const seenAt = sql`least(${until}::timestamptz, now())`
    await tx
      .insert(memoViews)
      .values({ memoId: id, userId, seenAt })
      .onConflictDoUpdate({
        target: [memoViews.memoId, memoViews.userId],
        set: { seenAt: sql`greatest(${memoViews.seenAt}, ${seenAt})` },
      })
    if (isInitiator || !latest) return
    const before = await tx.$count(
      memoEvents,
      and(
        eq(memoEvents.versionId, latest.id),
        eq(memoEvents.userId, userId),
        eq(memoEvents.kind, "opened")
      )
    )
    if (before === 0) {
      await write(tx, context, {
        memoId: id,
        versionId: latest.id,
        kind: "opened",
      })
    }
  })

/** The signatures of one version that are there already, by their step. */
export async function readMemoSignatures(
  context: Context & { secret: string | undefined },
  id: string,
  versionId: string
): Promise<Record<string, string>> {
  const { steps } = await findMemo(context, id)
  const signed = steps.filter(
    (step) => step.versionId === versionId && step.signatureId !== null
  )
  return Object.fromEntries(
    await Promise.all(
      signed.map(async (step) => [
        step.id,
        await readSignature(context.db, context.secret, step.signatureId!),
      ])
    )
  )
}
