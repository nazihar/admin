import { and, asc, eq, isNull, notInArray, sql } from "drizzle-orm"
import { z } from "zod"

import {
  activityLog,
  employees,
  files,
  memoCopies,
  memoFiles,
  memos,
  memoSteps,
  memoTemplateCopies,
  memoTemplateFiles,
  memoTemplates,
  memoTemplateSteps,
  memoVersions,
  users,
} from "../db/schema"
import type { MemoBox, MemoKind, MemoTemplates } from "../shared/memos"
import { requireAdmin } from "./actor"
import { currentStatuses } from "./current"
import type { Database } from "./database"
import { isThere } from "./files"
import { stillWorking } from "./find-people"
import { parseInput } from "./input"
import {
  addMemo,
  checkContent,
  deleteDraft,
  dropFileIfUnused,
  lockFiles,
} from "./memo-changes"
import { findMemo, type Context } from "./memos"
import { Refusal } from "./refusal"

// Memos that start with something: a template, or an earlier memo of the same
// person. Everyone uses the templates, and admins make them. They prepare one
// in a hidden draft of a memo, so everything works as it does for a memo, and
// nobody else sees a change before it is saved.

type Box = Record<keyof MemoBox, number | null>
type Content = {
  kind: MemoKind
  subject: string
  own: { role: string } & Box
  /** Everyone who signs after the writer, in their order. */
  steps: ({ employeeId: string; role: string } & Box)[]
  copied: string[]
  files: { fileId: string; kind: FileKind; pages: number | null }[]
}
type FileKind = (typeof memoFiles.$inferSelect)["kind"]

const boxOf = ({ page, x, y, width, height }: Box): Box => ({
  page,
  x,
  y,
  width,
  height,
})

async function contentOfTemplate(tx: Database, id: string): Promise<Content> {
  const [template] = await tx
    .select()
    .from(memoTemplates)
    .where(eq(memoTemplates.id, id))
  const steps = await tx
    .select()
    .from(memoTemplateSteps)
    .where(eq(memoTemplateSteps.templateId, id))
    .orderBy(asc(memoTemplateSteps.position))
  const copies = await tx
    .select({ id: memoTemplateCopies.employeeId })
    .from(memoTemplateCopies)
    .where(eq(memoTemplateCopies.templateId, id))
  return {
    kind: template.kind,
    subject: template.subject,
    own: template,
    steps,
    copied: copies.map((copy) => copy.id),
    files: await tx
      .select()
      .from(memoTemplateFiles)
      .where(eq(memoTemplateFiles.templateId, id)),
  }
}

async function contentOfVersion(
  tx: Database,
  version: { id: string; memoId: string; subject: string; kind: MemoKind }
): Promise<Content> {
  const [own, ...steps] = await tx
    .select()
    .from(memoSteps)
    .where(eq(memoSteps.versionId, version.id))
    .orderBy(asc(memoSteps.position))
  const copies = await tx
    .select({ id: memoCopies.employeeId })
    .from(memoCopies)
    .where(eq(memoCopies.memoId, version.memoId))
  return {
    kind: version.kind,
    subject: version.subject,
    own,
    steps,
    copied: copies.map((copy) => copy.id),
    files: await tx
      .select({
        fileId: memoFiles.fileId,
        kind: memoFiles.kind,
        pages: memoFiles.pages,
      })
      .from(memoFiles)
      .innerJoin(files, eq(files.id, memoFiles.fileId))
      .where(
        and(
          eq(memoFiles.versionId, version.id),
          notInArray(memoFiles.kind, ["paper", "new_paper"]),
          isThere
        )
      ),
  }
}

/** Without those who can't sign, the writer would not know who is missing. */
async function startDraft(
  tx: Database,
  { actor, today }: Context,
  { kind, subject, own, steps, copied, files: from }: Content,
  about: Pick<
    typeof memos.$inferInsert,
    "isTemplate" | "templateId" | "earlierId"
  >
): Promise<string> {
  const employeeId = actor.employeeId!
  const kept = await lockFiles(
    tx,
    from.map(({ fileId }) => fileId)
  )
  const shared = from.filter(({ fileId }) => kept.has(fileId))
  const [{ id }] = await tx
    .insert(memos)
    .values({
      ...about,
      // After any wait for a lock, unlike the time when it all began.
      createdAt: sql`statement_timestamp()`,
      changedAt: sql`statement_timestamp()`,
      subject,
      initiatorId: employeeId,
      firstWordId: shared.find(({ kind }) => kind === "word")?.fileId,
    })
    .returning({ id: memos.id })
  const [{ versionId }] = await tx
    .insert(memoVersions)
    .values({ memoId: id, version: 1, subject, kind })
    .returning({ versionId: memoVersions.id })
  const others = about.isTemplate
    ? steps
    : steps.filter((step) => step.employeeId !== employeeId)
  await tx.insert(memoSteps).values([
    { ...boxOf(own), versionId, position: 0, employeeId, role: own.role },
    ...others.map((step, index) => ({
      ...boxOf(step),
      versionId,
      position: index + 1,
      employeeId: step.employeeId,
      role: step.role,
    })),
  ])
  const here = await stillWorking(tx, copied, today)
  const readers = copied.filter(
    (one) => here.has(one) && (about.isTemplate || one !== employeeId)
  )
  if (readers.length > 0) {
    await tx
      .insert(memoCopies)
      .values(readers.map((one) => ({ memoId: id, employeeId: one })))
  }
  if (shared.length > 0) {
    await tx.insert(memoFiles).values(
      shared.map(({ fileId, kind, pages }) => ({
        versionId,
        fileId,
        kind,
        pages,
      }))
    )
  }
  return id
}

async function lockTemplate(tx: Database, id: string) {
  const [template] = await tx
    .select()
    .from(memoTemplates)
    .where(eq(memoTemplates.id, id))
    .for("update")
  if (!template) throw new Refusal("not_found")
  return template
}

const startInput = z.strictObject({
  from: z.enum(["template", "memo"]),
  id: z.uuid(),
})

/** A new draft, filled in from a template or from an own earlier memo. */
export async function startMemo(
  context: Context,
  input: unknown
): Promise<string> {
  if (!context.actor.employeeId) throw new Refusal("not_allowed")
  const { from, id } = parseInput(startInput, input)
  // On its own, so that it never holds files that saving a template waits for.
  await context.db.transaction((tx) => forgetUntouched(tx, context))
  return context.db.transaction(async (tx) => {
    if (from === "memo") {
      return startDraft(tx, context, await contentOfEarlier(tx, context, id), {
        earlierId: id,
      })
    }
    await lockTemplate(tx, id)
    const content = await contentOfTemplate(tx, id)
    return startDraft(tx, context, content, { templateId: id })
  })
}

/** Its attachments belong to the earlier one, such as last month's bill. */
async function contentOfEarlier(tx: Database, context: Context, id: string) {
  const { latest, isInitiator } = await findMemo({ ...context, db: tx }, id)
  if (!isInitiator || !latest) throw new Refusal("not_allowed")
  const content = await contentOfVersion(tx, latest)
  return {
    ...content,
    files: content.files.filter(({ kind }) => kind !== "attachment"),
  }
}

/** Those that this person started and left without changing anything. */
async function forgetUntouched(tx: Database, { actor }: Context) {
  const untouched = await tx
    .select({ id: memos.id })
    .from(memos)
    .where(
      and(
        eq(memos.initiatorId, actor.employeeId!),
        eq(memos.status, "draft"),
        eq(memos.isTemplate, false),
        sql`${memos.firstWordId} is not null`,
        eq(memos.changedAt, memos.createdAt),
        // One that was only just opened can still be open.
        sql`${memos.createdAt} < now() - interval '1 hour'`
      )
    )
    .orderBy(asc(memos.id))
    .for("update")
  for (const { id } of untouched) await deleteDraft(tx, id)
}

// The templates themselves.

/** The draft of a template that this person hasn't saved yet. */
const ownDraft = (
  tx: Database,
  { actor }: Context,
  templateId: string | null
) =>
  tx
    .select()
    .from(memos)
    .where(
      and(
        eq(memos.initiatorId, actor.employeeId!),
        eq(memos.isTemplate, true),
        templateId === null
          ? isNull(memos.templateId)
          : eq(memos.templateId, templateId)
      )
    )
    .limit(1)

export async function listMemoTemplates(
  context: Context
): Promise<MemoTemplates> {
  const { db, actor, today } = context
  if (!actor.employeeId) throw new Refusal("not_allowed")
  const statuses = currentStatuses(db, today)
  const all = await db
    .select({
      id: memoTemplates.id,
      subject: memoTemplates.subject,
      changedAt: memoTemplates.changedAt,
    })
    .from(memoTemplates)
    .orderBy(asc(sql`lower(${memoTemplates.subject})`))
  const steps = await db
    .select({
      templateId: memoTemplateSteps.templateId,
      code: employees.code,
      fullName: employees.fullName,
      isGone: sql<boolean>`(${users.id} is null or ${users.disabledAt} is not null
        or coalesce(${statuses.status} = 'left', false))`,
    })
    .from(memoTemplateSteps)
    .innerJoin(employees, eq(employees.id, memoTemplateSteps.employeeId))
    .leftJoin(users, eq(users.employeeId, employees.id))
    .leftJoin(statuses, eq(statuses.employeeId, employees.id))
    .orderBy(asc(memoTemplateSteps.position))
  const canChange = actor.roles.includes("admin")
  const [draft] = canChange ? await ownDraft(db, context, null) : []
  return {
    all: all.map(({ changedAt, ...template }) => ({
      ...template,
      changedAt: changedAt.toISOString(),
      approvers: steps
        .filter(({ templateId }) => templateId === template.id)
        .map(({ code, fullName, isGone }) => ({ code, fullName, isGone })),
    })),
    canChange,
    ownDraft: draft?.id ?? null,
  }
}

/** Starts a new template with what someone has filled in so far. */
export async function addTemplateDraft(
  context: Context,
  input: unknown
): Promise<string> {
  requireAdmin(context.actor)
  return addMemo(context, input, async (tx) => {
    await takeTurns(tx, context)
    const [before] = await ownDraft(tx, context, null)
    // It was started in another tab, and nobody would find it again.
    if (before) throw new Refusal("record_changed")
  })
}

/** Two tabs of the same admin must not start the same draft twice. */
const takeTurns = (tx: Database, { actor }: Context) =>
  tx
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, actor.userId))
    .for("no key update")

const fromMemoInput = z.strictObject({
  memo: z.uuid(),
  /** The draft that is open, which goes. */
  replaces: z.uuid().nullable(),
})

/** Starts a new template with one of this person's own memos. */
export async function startTemplateFromMemo(
  context: Context,
  input: unknown
): Promise<string> {
  requireAdmin(context.actor)
  if (!context.actor.employeeId) throw new Refusal("not_allowed")
  const { memo, replaces } = parseInput(fromMemoInput, input)
  return context.db.transaction(async (tx) => {
    await takeTurns(tx, context)
    const content = await contentOfEarlier(tx, context, memo)
    const [before] = await ownDraft(tx, context, null).for("update")
    if ((before?.id ?? null) !== replaces) throw new Refusal("record_changed")
    if (before) await deleteDraft(tx, before.id)
    return startDraft(tx, context, content, { isTemplate: true })
  })
}

/** Goes on with what this admin changed before, if they didn't save it. */
export async function openTemplateDraft(
  context: Context,
  id: string
): Promise<{ id: string; isResumed: boolean }> {
  requireAdmin(context.actor)
  if (!context.actor.employeeId) throw new Refusal("not_allowed")
  return context.db.transaction(async (tx) => {
    await takeTurns(tx, context)
    const [before] = await ownDraft(tx, context, id).for("update")
    const template = await lockTemplate(tx, id)
    if (before) {
      const isTouched = before.changedAt > before.createdAt
      if (isTouched && before.createdAt >= template.changedAt) {
        return { id: before.id, isResumed: true }
      }
      await deleteDraft(tx, before.id)
    }
    const content = await contentOfTemplate(tx, id)
    const about = { isTemplate: true, templateId: id }
    return {
      id: await startDraft(tx, context, content, about),
      isResumed: false,
    }
  })
}

/** From here on, new memos start with it. Those that are there stay the same. */
export async function saveMemoTemplate(
  context: Context,
  draftId: string
): Promise<void> {
  const { actor } = context
  requireAdmin(actor)
  await context.db.transaction(async (tx) => {
    const found = await findMemo({ ...context, db: tx }, draftId, {
      isLocked: true,
    })
    const { memo, draft } = found
    if (!memo.isTemplate || !draft) throw new Refusal("not_allowed")
    const { missing } = await checkContent(tx, context, found, draft)
    if (missing.length > 0) throw new Refusal("invalid", missing)

    const { kind, subject, own, steps, copied, files } = await contentOfVersion(
      tx,
      draft
    )
    const values = {
      ...boxOf(own),
      kind,
      subject,
      role: own.role,
      changedBy: actor.userId,
      // Later than any draft that was made from it before, even at once.
      changedAt: sql`clock_timestamp()`,
    }
    let id = memo.templateId
    let before: string[] = []
    if (id) {
      // Another admin may have saved it since this one opened it.
      const { changedAt } = await lockTemplate(tx, id)
      if (changedAt > memo.createdAt) throw new Refusal("record_changed")
      await tx.update(memoTemplates).set(values).where(eq(memoTemplates.id, id))
      before = await emptyTemplate(tx, id)
    } else {
      const [added] = await tx
        .insert(memoTemplates)
        .values(values)
        .returning({ id: memoTemplates.id })
      id = added.id
    }
    const templateId = id
    await lockFiles(tx, [...files.map(({ fileId }) => fileId), ...before])
    await tx.insert(memoTemplateSteps).values(
      steps.map((step, index) => ({
        ...boxOf(step),
        templateId,
        position: index + 1,
        employeeId: step.employeeId,
        role: step.role,
      }))
    )
    if (copied.length > 0) {
      await tx
        .insert(memoTemplateCopies)
        .values(copied.map((employeeId) => ({ templateId, employeeId })))
    }
    await tx
      .insert(memoTemplateFiles)
      .values(files.map((file) => ({ ...file, templateId })))
    await deleteDraft(tx, draftId)
    for (const fileId of before) await dropFileIfUnused(tx, fileId)
    await log(
      tx,
      context,
      memo.templateId ? "memo_template.changed" : "memo_template.added",
      { id, subject }
    )
  })
}

/** Returns the files that belonged to it. */
async function emptyTemplate(tx: Database, id: string): Promise<string[]> {
  await tx.delete(memoTemplateSteps).where(eq(memoTemplateSteps.templateId, id))
  await tx
    .delete(memoTemplateCopies)
    .where(eq(memoTemplateCopies.templateId, id))
  const removed = await tx
    .delete(memoTemplateFiles)
    .where(eq(memoTemplateFiles.templateId, id))
    .returning({ id: memoTemplateFiles.fileId })
  return removed.map((file) => file.id).sort()
}

const log = (
  tx: Database,
  { actor }: Context,
  action: string,
  { id, subject }: { id: string; subject: string }
) =>
  tx.insert(activityLog).values({
    actorId: actor.userId,
    action,
    details: { id, field: subject },
  })

export async function removeMemoTemplate(
  context: Context,
  id: string
): Promise<void> {
  requireAdmin(context.actor)
  await context.db.transaction(async (tx) => {
    // Drafts first, as when one is saved, so that two never wait for each other.
    const drafts = await tx
      .select({ id: memos.id })
      .from(memos)
      .where(and(eq(memos.templateId, id), eq(memos.isTemplate, true)))
      .orderBy(asc(memos.id))
      .for("update")
    const template = await lockTemplate(tx, id)
    for (const draft of drafts) await deleteDraft(tx, draft.id)
    for (const fileId of await emptyTemplate(tx, id)) {
      await dropFileIfUnused(tx, fileId)
    }
    await tx.delete(memoTemplates).where(eq(memoTemplates.id, id))
    await log(tx, context, "memo_template.removed", template)
  })
}
