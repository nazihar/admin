import {
  and,
  eq,
  exists,
  gte,
  inArray,
  isNotNull,
  isNull,
  like,
  max,
  ne,
  notExists,
  or,
  sql,
} from "drizzle-orm"
import type { PgColumn } from "drizzle-orm/pg-core"

import type { Database } from "../worker/database"
import { details } from "../worker/delete-record"
import type { Files } from "../worker/files"
import {
  CannotMove,
  movedMemos,
  moveOldApp,
  neededPeople,
  peopleOf,
  removedAction,
  wasNeeded,
  type Moved,
} from "./move-old-memo-app"
import { newIdOf, type OldApp } from "./old-memo-app"
import {
  activityLog,
  attachedFiles,
  departments,
  designations,
  emails,
  employeeDocuments,
  employees,
  files,
  jobHistory,
  memoCopies,
  memoEvents,
  memoFiles,
  memoMarks,
  memoReplies,
  memos,
  memoSteps,
  memoTemplateCopies,
  memoTemplateFiles,
  memoTemplates,
  memoTemplateSteps,
  memoVersions,
  news,
  noticeReads,
  personalContacts,
  signatures,
  signInTries,
  statusHistory,
  taskViews,
  users,
  wordLinks,
} from "./schema"

// Tries the move with the real old memos on the test site, and takes all of it
// away again. The people get a record whose login is switched off and whose
// address doesn't exist, so nobody but the owner can sign in or gets an email.
// See docs/old-memo-app.md.

/** Says since when, and which signatures the owner's made-up person got. */
const startAction = "old_memo.trial"
const endAction = "old_memo.trial_removed"
const personAction = "old_memo.trial_person"

const jobOfTrial = "From the old memo app"
const sinceWhen = "2026-01-04"

export type Trial = Moved & {
  people: number
  memosOfTheOwner: number
  /** Others, which they can only read. */
  copiesForTheOwner: number
  /** Besides the owner. They see the names, but not the memos. */
  othersWhoCanSignIn: number
}

export type Removed = {
  memos: number
  templates: number
  files: number
  signatures: number
  people: number
  /** Something else points to them, so they only lost their name. */
  peopleWithoutName: number
}

export type Owner = {
  /** What they sign in to the test site with. */
  email: string
  /** Theirs in the old app. */
  oldEmail: string
  /** Gets a copy of every approved memo that they aren't part of. */
  readsAll?: boolean
  /** Takes the place of whoever is part of the most memos. */
  standsIn?: boolean
}

class OnlyChecked extends Error {}

const isSame = (one: string, other: string) =>
  one.trim().toLowerCase() === other.trim().toLowerCase()

/** The made-up people have addresses that no real site has. */
async function requireTestSite(db: Database) {
  const madeUp = like(employees.companyEmail, "person%@example.com")
  if ((await db.$count(employees, madeUp)) < 3) {
    throw new CannotMove("This isn't the test site.")
  }
}

/** Either everything comes, or nothing. A check forgets all of it. */
export async function tryOldApp(
  db: Database,
  { store, secret }: Files,
  old: OldApp,
  owner: Owner,
  { onlyCheck, isMadeUp = false }: { onlyCheck: boolean; isMadeUp?: boolean }
): Promise<Trial> {
  await requireTestSite(db)
  const written: string[] = []
  const write: typeof store.write = async (id, content) => {
    if (onlyCheck) return
    written.push(id)
    await store.write(id, content)
  }
  let trial: Trial | undefined
  try {
    await db.transaction(async (tx) => {
      trial = await start(
        tx,
        { store: { ...store, write }, secret },
        old,
        owner,
        isMadeUp
      )
      if (onlyCheck) throw new OnlyChecked()
    })
  } catch (error) {
    if (!(error instanceof OnlyChecked)) {
      // Nobody can read them without the database, but they are still real.
      for (const id of written) await store.remove(id)
      throw error
    }
  }
  return trial!
}

async function start(
  tx: Database,
  context: Files,
  old: OldApp,
  owner: Owner,
  isMadeUp: boolean
): Promise<Trial> {
  if (await startOfTrial(tx)) {
    throw new CannotMove("The real memos are there already. Remove them first.")
  }
  const [login] = await tx
    .select({ employeeId: employees.id, email: employees.companyEmail })
    .from(users)
    .innerJoin(employees, eq(employees.id, users.employeeId))
    .where(sql`lower(${users.email}) = lower(${owner.email.trim()})`)
  if (!login) throw new CannotMove("The owner has no login on the test site.")
  const ownerThere = owner.standsIn
    ? busiestOf(old)
    : old.people.find(({ email }) => isSame(email, owner.oldEmail))
  if (!ownerThere) {
    throw new CannotMove(
      "The owner's address isn't in the old app. Save the one from there as the secret OLD_APP_EMAIL."
    )
  }

  const needed = neededPeople(old)
  needed.delete(ownerThere.id)
  const emailOf = new Map([[ownerThere.id, login.email]])
  await addPeople(tx, old, needed, emailOf)

  const ofOwner = eq(signatures.employeeId, login.employeeId)
  const signaturesOfOwner = async () =>
    (
      await tx.select({ id: signatures.id }).from(signatures).where(ofOwner)
    ).map(({ id }) => id)
  const before = new Set(await signaturesOfOwner())
  const moved = await moveOldApp(tx, context, {
    ...old,
    // Also those whose login was deleted there.
    people: [...emailOf].map(([id, email]) => ({
      name: "",
      signature: null,
      ...old.people.find((person) => person.id === id),
      id,
      email,
      passwordHash: null,
    })),
  })
  const copies = owner.readsAll
    ? await addCopies(tx, old, ownerThere.id, login.employeeId)
    : 0
  const added = (await signaturesOfOwner()).filter((id) => !before.has(id))
  await tx
    .insert(activityLog)
    .values({ action: startAction, details: { signatures: added, isMadeUp } })

  return {
    people: needed.size,
    memosOfTheOwner: old.memos.filter(
      (memo) => wasNeeded(memo) && peopleOf(memo).includes(ownerThere.id)
    ).length,
    copiesForTheOwner: copies,
    othersWhoCanSignIn: await tx.$count(
      users,
      and(
        isNotNull(users.authUserId),
        isNull(users.disabledAt),
        ne(users.employeeId, login.employeeId)
      )
    ),
    ...moved,
  }
}

function busiestOf(old: OldApp) {
  const all = old.memos
    .filter(wasNeeded)
    .flatMap((memo) => [...new Set(peopleOf(memo))])
  const countOf = (id: string) => all.filter((one) => one === id).length
  return old.people.toSorted((a, b) => countOf(b.id) - countOf(a.id)).at(0)
}

/** Nobody but the writer and those who sign sees a memo before it is approved. */
async function addCopies(
  tx: Database,
  old: OldApp,
  ownerThere: string,
  employeeId: string
) {
  const others = old.memos
    .filter((memo) => !peopleOf(memo).includes(ownerThere))
    .map(({ id }) => newIdOf("memo", id))
  const approved = await tx
    .select({ memoId: memos.id })
    .from(memos)
    .where(and(inArray(memos.id, others), eq(memos.status, "approved")))
  if (approved.length > 0) {
    await tx
      .insert(memoCopies)
      .values(approved.map(({ memoId }) => ({ memoId, employeeId })))
  }
  return approved.length
}

async function addPeople(
  tx: Database,
  old: OldApp,
  needed: Set<string>,
  emailOf: Map<string, string>
) {
  if (needed.size === 0) return
  // They can still be there, if someone had to stay after the last trial.
  const jobOf = async (table: typeof departments | typeof designations) => {
    const isJob = eq(table.name, jobOfTrial)
    const [found] = await tx.select().from(table).where(isJob)
    if (found) return found.id
    const [added] = await tx
      .insert(table)
      .values({ name: jobOfTrial })
      .returning()
    return added.id
  }
  const departmentId = await jobOf(departments)
  const designationId = await jobOf(designations)
  const [{ last }] = await tx
    .select({ last: max(employees.number) })
    .from(employees)
  let number = last ?? 0
  for (const id of needed) {
    const name = old.people.find((person) => person.id === id)?.name.trim()
    const email = `old-memo-app-${++number}@example.invalid`
    emailOf.set(id, email)
    const [{ id: employeeId }] = await tx
      .insert(employees)
      .values({
        number,
        fullName: name || "Without a name",
        companyEmail: email,
        joiningDate: sinceWhen,
      })
      .returning({ id: employees.id })
    await tx
      .insert(personalContacts)
      .values({ employeeId, primaryMobile: "01000 000000" })
    await tx.insert(jobHistory).values({
      employeeId,
      effectiveFrom: sinceWhen,
      departmentId,
      designationId,
      employmentType: "permanent",
    })
    await tx
      .insert(statusHistory)
      .values({ employeeId, effectiveFrom: sinceWhen, status: "confirmed" })
    await tx.insert(users).values({ employeeId, email, disabledAt: new Date() })
    await tx.insert(activityLog).values({ action: personAction, employeeId })
  }
}

/** The one that is there now. */
async function startOfTrial(db: Database) {
  const [last] = await db
    .select({
      action: activityLog.action,
      at: activityLog.at,
      details: activityLog.details,
    })
    .from(activityLog)
    .where(inArray(activityLog.action, [startAction, endAction]))
    .orderBy(sql`${activityLog.id} desc`)
    .limit(1)
  if (last?.action !== startAction) return null
  const about = last.details as { signatures: string[]; isMadeUp: boolean }
  return { at: last.at, ...about }
}

/**
 * Removes every memo that came from the old app, and whatever can have a part
 * of one: all memos, templates, files and signatures that were made or changed
 * during the trial, and what emails and the bell said. Either all of it goes,
 * or nothing.
 */
export async function removeTrial(
  db: Database,
  { store }: Pick<Files, "store">,
  { onlyMadeUp = false } = {}
): Promise<Removed> {
  await requireTestSite(db)
  return db.transaction(async (tx) => {
    const trial = await startOfTrial(tx)
    if (onlyMadeUp && trial && !trial.isMadeUp) {
      throw new CannotMove("The real memos are there. Remove them first.")
    }
    const people = await idsOf(
      tx
        .select({ id: employees.id })
        .from(employees)
        .innerJoin(activityLog, eq(activityLog.employeeId, employees.id))
        .where(eq(activityLog.action, personAction))
    )
    const logins = await idsOf(
      tx
        .select({ id: users.id })
        .from(users)
        .where(inArray(users.employeeId, people))
    )
    const during = (column: PgColumn) =>
      trial ? gte(column, trial.at) : sql`false`
    const signatureIds = await idsOf(
      tx
        .select({ id: signatures.id })
        .from(signatures)
        .where(
          or(
            inArray(signatures.employeeId, people),
            inArray(signatures.id, trial?.signatures ?? []),
            during(signatures.createdAt)
          )
        )
    )

    const moved = await movedMemos(tx)
    const memoIds = await idsOf(
      tx
        .select({ id: memos.id })
        .from(memos)
        .where(
          or(
            inArray(memos.id, moved),
            inArray(memos.initiatorId, people),
            during(memos.createdAt),
            during(memos.changedAt),
            exists(
              tx
                .select({ id: files.id })
                .from(memoVersions)
                .innerJoin(memoFiles, eq(memoFiles.versionId, memoVersions.id))
                .innerJoin(files, eq(files.id, memoFiles.fileId))
                .where(
                  and(
                    eq(memoVersions.memoId, memos.id),
                    during(files.createdAt)
                  )
                )
            ),
            exists(
              tx
                .select({ id: memoSteps.id })
                .from(memoSteps)
                .innerJoin(
                  memoVersions,
                  eq(memoVersions.id, memoSteps.versionId)
                )
                .where(
                  and(
                    eq(memoVersions.memoId, memos.id),
                    or(
                      inArray(memoSteps.employeeId, people),
                      inArray(memoSteps.signatureId, signatureIds)
                    )
                  )
                )
            )
          )
        )
    )
    const versionIds = await idsOf(
      tx
        .select({ id: memoVersions.id })
        .from(memoVersions)
        .where(inArray(memoVersions.memoId, memoIds))
    )
    const ofVersions = await idsOf(
      tx
        .select({ id: memoFiles.fileId })
        .from(memoFiles)
        .where(inArray(memoFiles.versionId, versionIds))
    )
    const templateIds = await idsOf(
      tx
        .select({ id: memoTemplates.id })
        .from(memoTemplates)
        .leftJoin(
          memoTemplateSteps,
          eq(memoTemplateSteps.templateId, memoTemplates.id)
        )
        .leftJoin(
          memoTemplateCopies,
          eq(memoTemplateCopies.templateId, memoTemplates.id)
        )
        .where(
          or(
            during(memoTemplates.changedAt),
            inArray(memoTemplateSteps.employeeId, people),
            inArray(memoTemplateCopies.employeeId, people)
          )
        )
    )
    const ofTemplates = await idsOf(
      tx
        .select({ id: memoTemplateFiles.fileId })
        .from(memoTemplateFiles)
        .where(inArray(memoTemplateFiles.templateId, templateIds))
    )

    const marks = tx
      .select({ id: memoMarks.id })
      .from(memoMarks)
      .where(inArray(memoMarks.memoId, memoIds))
    await tx.delete(memoReplies).where(inArray(memoReplies.markId, marks))
    await tx.delete(memoMarks).where(inArray(memoMarks.memoId, memoIds))
    await tx.delete(memoEvents).where(inArray(memoEvents.memoId, memoIds))
    await tx.delete(memos).where(inArray(memos.id, memoIds))
    await tx.delete(memoTemplates).where(inArray(memoTemplates.id, templateIds))

    // Also those that someone replaced since then, which nothing points to.
    const places = [
      memoFiles.fileId,
      memoTemplateFiles.fileId,
      attachedFiles.fileId,
      employeeDocuments.fileId,
      memos.firstWordId,
      wordLinks.fileId,
    ]
    const removedFiles = await tx
      .delete(files)
      .where(
        and(
          or(
            inArray(files.id, [...ofVersions, ...ofTemplates]),
            inArray(files.addedBy, logins),
            during(files.createdAt)
          ),
          ...places.map((column) =>
            notExists(
              tx
                .select({ one: sql`1` })
                .from(column.table)
                .where(eq(column, files.id))
            )
          )
        )
      )
      .returning({ id: files.id })

    // Their words can name a memo or a person.
    const about = (path: PgColumn) =>
      inArray(sql`split_part(${path}, '/', 3)`, memoIds)
    await tx
      .delete(news)
      .where(
        or(about(news.path), inArray(news.byUserId, logins), during(news.at))
      )
    const told = or(about(emails.path), during(emails.createdAt))
    await tx.delete(emails).where(and(told, isNull(emails.sentAt)))
    // Those that were sent still count for the limit of the day.
    await tx
      .update(emails)
      .set({ subject: "Removed", text: "Removed", topics: [] })
      .where(told)

    await tx.delete(signatures).where(inArray(signatures.id, signatureIds))
    const peopleWithoutName = await removePeople(tx, people)

    for (const id of moved) {
      await tx
        .insert(activityLog)
        .values({ action: removedAction, details: { id } })
    }
    if (trial) await tx.insert(activityLog).values({ action: endAction })
    // Last, because this can't be undone. If it fails, all of it can run again.
    for (const { id } of removedFiles) await store.remove(id)

    return {
      memos: memoIds.length,
      templates: templateIds.length,
      files: removedFiles.length,
      signatures: signatureIds.length,
      people: people.length - peopleWithoutName,
      peopleWithoutName,
    }
  })
}

const idsOf = async (question: PromiseLike<{ id: string }[]>) => [
  ...new Set((await question).map(({ id }) => id)),
]

/** Gives how many had to stay, without their name. */
async function removePeople(tx: Database, people: string[]): Promise<number> {
  let stayed = 0
  for (const id of people) {
    try {
      await tx.transaction(async (one) => {
        const logins = one
          .select({ id: users.id })
          .from(users)
          .where(eq(users.employeeId, id))
        for (const table of details) {
          await one.delete(table).where(eq(table.employeeId, id))
        }
        for (const table of [emails, signInTries, noticeReads, taskViews]) {
          await one.delete(table).where(inArray(table.userId, logins))
        }
        await one.delete(users).where(eq(users.employeeId, id))
        await one.delete(employees).where(eq(employees.id, id))
      })
    } catch (error) {
      const { code } = (error as { cause?: { code?: string } }).cause ?? {}
      // Something still points to them, such as a task that they were given.
      if (code !== "23503") throw error
      await tx
        .update(employees)
        .set({ fullName: "Removed person", nameBangla: null, workPhone: null })
        .where(eq(employees.id, id))
      stayed++
    }
  }
  if (stayed === 0) {
    // Someone made up can have it now.
    const isFree = (
      table: typeof departments | typeof designations,
      used: PgColumn
    ) =>
      and(
        eq(table.name, jobOfTrial),
        notExists(
          tx
            .select({ id: jobHistory.id })
            .from(jobHistory)
            .where(eq(used, table.id))
        )
      )
    await tx
      .delete(departments)
      .where(isFree(departments, jobHistory.departmentId))
    await tx
      .delete(designations)
      .where(isFree(designations, jobHistory.designationId))
  }
  return stayed
}
