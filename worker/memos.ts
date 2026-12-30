import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import {
  designations,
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
  memoTemplates,
  memoVersions,
  memoViews,
  users,
} from "../db/schema"
import type { PersonLink } from "../shared/employees"
import {
  isInPreparation,
  type MemoDetails,
  type MemoFile,
  type MemoPerson,
  type MemoStep,
  type MemoSummary,
  type MemoVersion,
  type SignedPaper,
} from "../shared/memos"
import { officeTimeZone } from "../shared/today"
import type { Actor } from "./actor"
import { currentStatuses, nearest } from "./current"
import type { Database } from "./database"
import { isThere } from "./files"
import { Refusal } from "./refusal"
import { userName } from "./user-name"

// Who sees a memo. Before it is published, only its initiator. After that also
// its approvers, and whoever signed or returned an earlier version. People who
// get a copy see it once it is approved, without the review. Nobody else
// learns that it exists, not even HR or admins. The changes themselves are in
// worker/memo-changes.ts.

export type Context = { db: Database; actor: Actor; today: string }

type MemoRow = typeof memos.$inferSelect
type VersionRow = typeof memoVersions.$inferSelect
export type StepRow = typeof memoSteps.$inferSelect

export type FoundMemo = {
  memo: MemoRow
  /** The newest first, with only those that this person may see. */
  versions: VersionRow[]
  /** The version in preparation, if this person prepares it. */
  draft: VersionRow | undefined
  /** The last one that was published. */
  latest: VersionRow | undefined
  /** Of the versions above, in their order. */
  steps: StepRow[]
  /** Whose turn it is. */
  next: StepRow | undefined
  isInitiator: boolean
  /** Has to sign the last published version, or did. */
  isApprover: boolean
  canReview: boolean
}

/** Also once it is approved, such as when a page is missing in the scan. */
export const canAddPaper = ({ memo, latest, isInitiator }: FoundMemo) =>
  isInitiator &&
  latest?.kind === "paper" &&
  (memo.status === "paper" || memo.status === "approved")

/** Refuses with "not found", so nobody learns what they can't see. */
export async function findMemo(
  { db, actor }: Context,
  id: string,
  { isLocked = false } = {}
): Promise<FoundMemo> {
  const { employeeId } = actor
  const query = db.select().from(memos).where(eq(memos.id, id)).$dynamic()
  const [memo] = await (isLocked ? query.for("update") : query)
  if (!memo || !employeeId) throw new Refusal("not_found")

  const all = await db
    .select()
    .from(memoVersions)
    .where(eq(memoVersions.memoId, id))
    .orderBy(desc(memoVersions.version))
  const steps = await db
    .select()
    .from(memoSteps)
    .where(
      inArray(
        memoSteps.versionId,
        all.map((version) => version.id)
      )
    )
    .orderBy(asc(memoSteps.position))
  const isInitiator = memo.initiatorId === employeeId
  const published = all.filter(({ publishedAt }) => publishedAt !== null)
  const latest = published.at(0)
  const own = steps.filter(
    (step) =>
      step.employeeId === employeeId &&
      step.position > 0 &&
      published.some((version) => version.id === step.versionId)
  )
  const isApprover = own.some(({ versionId }) => versionId === latest?.id)
  const canReview =
    isInitiator ||
    isApprover ||
    own.some(({ signedAt, returnedAt }) => signedAt ?? returnedAt)

  let versions = isInitiator ? all : published
  if (!canReview) {
    const isCopied =
      memo.status === "approved" &&
      (await db.$count(
        memoCopies,
        and(eq(memoCopies.memoId, id), eq(memoCopies.employeeId, employeeId))
      )) > 0
    if (!isCopied) throw new Refusal("not_found")
    versions = published.slice(0, 1)
  }
  return {
    memo,
    versions,
    draft: isInitiator
      ? all.find(({ publishedAt }) => publishedAt === null)
      : undefined,
    latest,
    steps: steps.filter((step) =>
      versions.some((version) => version.id === step.versionId)
    ),
    next:
      memo.status === "waiting"
        ? steps.find(
            (step) => step.versionId === latest?.id && step.signedAt === null
          )
        : undefined,
    isInitiator,
    isApprover,
    canReview,
  }
}

/** Until when someone is on leave, if they are today. */
const awayUntil = (today: string) =>
  sql<string | null>`(
    select max(away_dates.ends_on)::text from requests as away
    join leave_requests as away_dates on away_dates.request_id = away.id
    where away.employee_id = ${employees.id}
      and away.status = 'approved'
      and ${today}::date between away_dates.starts_on and away_dates.ends_on
  )`

type Person = PersonLink & {
  id: string
  awayUntil: string | null
  isGone: boolean
}

/** Everyone in a memo, by the ID of their record. */
async function findPeople(
  db: Database,
  today: string,
  ids: string[]
): Promise<Map<string, Person>> {
  if (ids.length === 0) return new Map()
  const statuses = currentStatuses(db, today)
  const people = await db
    .select({
      id: employees.id,
      code: employees.code,
      fullName: employees.fullName,
      awayUntil: awayUntil(today),
      isGone: sql<boolean>`(${users.id} is null or ${users.disabledAt} is not null
        or coalesce(${statuses.status} = 'left', false))`,
    })
    .from(employees)
    .leftJoin(users, eq(users.employeeId, employees.id))
    .leftJoin(statuses, eq(statuses.employeeId, employees.id))
    .where(inArray(employees.id, [...new Set(ids)]))
  return new Map(people.map((person) => [person.id, person]))
}

/**
 * Designations by step. Whoever has answered keeps the one from that day, so
 * an old memo prints the same after a promotion.
 */
async function findTitles(
  db: Database,
  today: string,
  steps: string[]
): Promise<Map<string, string>> {
  const day = sql`coalesce(
    (coalesce(${memoSteps.signedAt}, ${memoSteps.returnedAt})
      at time zone ${officeTimeZone})::date,
    ${today}::date
  )`
  const titles = await db
    .selectDistinctOn([memoSteps.id], {
      id: memoSteps.id,
      name: designations.name,
    })
    .from(memoSteps)
    .innerJoin(jobHistory, eq(jobHistory.employeeId, memoSteps.employeeId))
    .innerJoin(designations, eq(designations.id, jobHistory.designationId))
    .where(inArray(memoSteps.id, steps))
    .orderBy(memoSteps.id, ...nearest(jobHistory.effectiveFrom, day))
  return new Map(titles.map(({ id, name }) => [id, name]))
}

const link = ({ code, fullName }: PersonLink): PersonLink => ({
  code,
  fullName,
})

/** Everyone who can be asked to sign: with a login, and still working here. */
export async function listMemoPeople(
  { db, actor, today }: Context,
  /** Whoever makes a template can also be one of its approvers. */
  { withSelf = false } = {}
): Promise<MemoPerson[]> {
  if (!actor.employeeId) throw new Refusal("not_allowed")
  const statuses = currentStatuses(db, today)
  return db
    .select({
      code: employees.code,
      fullName: employees.fullName,
      awayUntil: awayUntil(today),
    })
    .from(employees)
    .innerJoin(users, eq(users.employeeId, employees.id))
    .innerJoin(statuses, eq(statuses.employeeId, employees.id))
    .where(
      and(
        isNull(users.disabledAt),
        ne(statuses.status, "left"),
        withSelf ? undefined : ne(employees.id, actor.employeeId)
      )
    )
    .orderBy(asc(employees.number))
}

/** For "same people as last time", without those who can't sign anymore. */
export async function getLastSigners(context: Context): Promise<string[]> {
  const { db, actor } = context
  if (!actor.employeeId) throw new Refusal("not_allowed")
  const [last] = await db
    .select({ id: memoVersions.id })
    .from(memoVersions)
    .innerJoin(memos, eq(memos.id, memoVersions.memoId))
    .where(
      and(
        eq(memos.initiatorId, actor.employeeId),
        isNotNull(memoVersions.publishedAt)
      )
    )
    .orderBy(desc(memoVersions.publishedAt))
    .limit(1)
  if (!last) return []
  const approvers = await db
    .select({ code: employees.code })
    .from(memoSteps)
    .innerJoin(employees, eq(employees.id, memoSteps.employeeId))
    .where(and(eq(memoSteps.versionId, last.id), gt(memoSteps.position, 0)))
    .orderBy(asc(memoSteps.position))
  const able = new Set((await listMemoPeople(context)).map(({ code }) => code))
  return approvers.map(({ code }) => code).filter((code) => able.has(code))
}

/**
 * What others did since this person last saw the memo, if it concerns them:
 * for the initiator an answer or a takeover, for a copy that it is approved,
 * and shared marks and replies for everyone in the review.
 */
const newsFor = (actor: Actor, reviews: ReturnType<typeof isInReview>) => {
  const seenAt = sql`coalesce((
    select ${memoViews.seenAt} from ${memoViews}
    where ${memoViews.memoId} = ${memos.id}
      and ${memoViews.userId} = ${actor.userId}
  ), '-infinity')`
  const isMine = sql`${memos.initiatorId} = ${actor.employeeId}`
  return sql<boolean>`(
    (${isMine} and exists (
      select 1 from ${memoEvents}
      where ${memoEvents.memoId} = ${memos.id}
        and ${memoEvents.userId} <> ${actor.userId}
        and ${memoEvents.at} > ${seenAt}
        and (${memoEvents.kind} in ('returned', 'handed_over')
          or (${memoEvents.kind} in ('signed', 'approved')
            and ${memos.status} in ('paper', 'approved')))
    ))
    or (not ${reviews} and ${seenAt} = '-infinity')
    or (${reviews} and ${memos.status} in ('waiting', 'returned', 'taken_back')
      and (exists (
        select 1 from ${memoMarks}
        where ${memoMarks.memoId} = ${memos.id}
          and ${memoMarks.userId} <> ${actor.userId}
          and ${memoMarks.sharedAt} > ${seenAt}
      ) or exists (
        select 1 from ${memoReplies}
        join ${memoMarks} on ${memoMarks.id} = ${memoReplies.markId}
        where ${memoMarks.memoId} = ${memos.id}
          and ${memoReplies.userId} <> ${actor.userId}
          and ${memoReplies.at} > ${seenAt}
      )))
  )`
}

/** For a query with memos and their last published version. */
const isInReview = (actor: Actor, latestId: typeof memoVersions.id) =>
  sql<boolean>`(${memos.initiatorId} = ${actor.employeeId} or exists (
    select 1 from ${memoSteps}
    join ${memoVersions} as of_step on of_step.id = ${memoSteps.versionId}
    where of_step.memo_id = ${memos.id}
      and of_step.published_at is not null
      and ${memoSteps.employeeId} = ${actor.employeeId}
      and ${memoSteps.position} > 0
      and (of_step.id = ${latestId}
        or ${memoSteps.signedAt} is not null
        or ${memoSteps.returnedAt} is not null)
  ))`

/** Every memo that this person can read. The last change comes first. */
export async function listMemos({
  db,
  actor,
  today,
}: Context): Promise<MemoSummary[]> {
  const { employeeId } = actor
  if (!employeeId) return []
  const latest = db
    .selectDistinctOn([memoVersions.memoId])
    .from(memoVersions)
    .where(sql`${memoVersions.publishedAt} is not null`)
    .orderBy(memoVersions.memoId, desc(memoVersions.version))
    .as("latest")
  const latestId = latest.id as unknown as typeof memoVersions.id
  const next = db
    .selectDistinctOn([memoSteps.versionId], {
      versionId: memoSteps.versionId,
      employeeId: memoSteps.employeeId,
    })
    .from(memoSteps)
    .where(isNull(memoSteps.signedAt))
    .orderBy(memoSteps.versionId, asc(memoSteps.position))
    .as("next")
  const initiator = alias(employees, "initiator")
  const signer = alias(employees, "signer")
  const signerUser = alias(users, "signer_user")
  const statuses = currentStatuses(db, today)
  const reviews = isInReview(actor, latestId)

  const rows = await db
    .select({
      id: memos.id,
      number: memos.number,
      subject: memos.subject,
      status: memos.status,
      version: latest.version,
      kind: latest.kind,
      initiatorId: memos.initiatorId,
      initiator: { code: initiator.code, fullName: initiator.fullName },
      nextId: next.employeeId,
      waitsFor: { code: signer.code, fullName: signer.fullName },
      isNextGone: sql<boolean>`(${signerUser.id} is null or ${signerUser.disabledAt} is not null
        or coalesce(${statuses.status} = 'left', false))`,
      at: memos.changedAt,
      isApprover: sql<boolean>`exists (
        select 1 from ${memoSteps}
        where ${memoSteps.versionId} = ${latest.id}
          and ${memoSteps.employeeId} = ${employeeId}
          and ${memoSteps.position} > 0
      )`,
      hasNews: newsFor(actor, reviews),
    })
    .from(memos)
    .innerJoin(initiator, eq(initiator.id, memos.initiatorId))
    .leftJoin(latest, eq(latest.memoId, memos.id))
    .leftJoin(
      next,
      and(eq(next.versionId, latest.id), eq(memos.status, "waiting"))
    )
    .leftJoin(signer, eq(signer.id, next.employeeId))
    .leftJoin(signerUser, eq(signerUser.employeeId, next.employeeId))
    .leftJoin(statuses, eq(statuses.employeeId, next.employeeId))
    .where(
      and(
        eq(memos.isTemplate, false),
        or(
          reviews,
          and(
            eq(memos.status, "approved"),
            sql`exists (select 1 from ${memoCopies}
              where ${memoCopies.memoId} = ${memos.id}
                and ${memoCopies.employeeId} = ${employeeId})`
          )
        )
      )
    )
    .orderBy(desc(memos.changedAt))
  return rows.map(
    ({
      initiatorId,
      nextId,
      isNextGone,
      waitsFor,
      kind,
      version,
      at,
      ...memo
    }) => ({
      ...memo,
      kind: kind ?? "sign",
      version: version ?? 1,
      at: at.toISOString(),
      waitsFor,
      isMine: initiatorId === employeeId,
      isMyTurn: nextId === employeeId,
      needsOther: initiatorId === employeeId && nextId !== null && isNextGone,
    })
  )
}

/** For the home page: what this person has to do or to see. */
export async function listWaitingMemos(
  context: Context
): Promise<MemoSummary[]> {
  return (await listMemos(context)).filter(
    ({ isMyTurn, needsOther, hasNews, isMine, status }) =>
      isMyTurn ||
      needsOther ||
      hasNews ||
      (isMine && (status === "returned" || status === "paper"))
  )
}

export async function getMemo(
  context: Context,
  id: string
): Promise<MemoDetails> {
  const { db, actor, today } = context
  const found = await findMemo(context, id)
  const { memo, versions, draft, latest, steps, next } = found
  const { isInitiator, isApprover, canReview } = found

  // Before the rest, so that nothing after it counts as seen.
  const [{ readAt }] = await db
    .select({ readAt: sql`now()`.mapWith(memos.changedAt) })
    .from(memos)
    .where(eq(memos.id, id))
  const copies = await db
    .select({ id: memoCopies.employeeId })
    .from(memoCopies)
    .where(eq(memoCopies.memoId, id))
  const earlier = alias(memos, "earlier")
  const fromPerson = alias(employees, "event_from")
  const toPerson = alias(employees, "event_to")
  const events = await db
    .select({
      id: memoEvents.id,
      versionId: memoEvents.versionId,
      kind: memoEvents.kind,
      at: memoEvents.at,
      by: userName(employees),
      message: memoEvents.message,
      from: { code: fromPerson.code, fullName: fromPerson.fullName },
      to: { code: toPerson.code, fullName: toPerson.fullName },
    })
    .from(memoEvents)
    .innerJoin(users, eq(users.id, memoEvents.userId))
    .leftJoin(employees, eq(employees.id, users.employeeId))
    .leftJoin(fromPerson, eq(fromPerson.id, memoEvents.fromId))
    .leftJoin(toPerson, eq(toPerson.id, memoEvents.toId))
    .where(eq(memoEvents.memoId, id))
    .orderBy(asc(memoEvents.id))
  const versionFiles = await db
    .select({
      versionId: memoFiles.versionId,
      kind: memoFiles.kind,
      file: {
        id: files.id,
        name: files.name,
        type: files.type,
        size: files.size,
      },
    })
    .from(memoFiles)
    .innerJoin(files, eq(files.id, memoFiles.fileId))
    .where(
      and(
        inArray(
          memoFiles.versionId,
          versions.map((version) => version.id)
        ),
        isThere
      )
    )
    .orderBy(asc(files.createdAt))
  const people = await findPeople(db, today, [
    memo.initiatorId,
    ...copies.map((copy) => copy.id),
    ...steps.map(({ employeeId }) => employeeId),
    ...(next ? [next.employeeId] : []),
  ])
  const person = (personId: string) => people.get(personId)!
  const titles = await findTitles(
    db,
    today,
    steps.map((step) => step.id)
  )

  const stepOf = (step: StepRow): MemoStep => {
    const { page, x, y, width, height, signedAt, returnedAt } = step
    const isNext = step.id === next?.id
    const who = person(step.employeeId)
    return {
      id: step.id,
      position: step.position,
      person: link(who),
      designation: titles.get(step.id) ?? null,
      box:
        page === null
          ? null
          : { page, x: x!, y: y!, width: width!, height: height! },
      status: signedAt
        ? "signed"
        : returnedAt
          ? "returned"
          : isNext
            ? "waiting"
            : "later",
      answeredAt: (signedAt ?? returnedAt)?.toISOString() ?? null,
      reason: step.reason,
      awayUntil: isNext ? who.awayUntil : null,
      isGone:
        (isNext || step.versionId === draft?.id) &&
        step.position > 0 &&
        who.isGone,
    }
  }
  const paperNames = await db
    .select({ id: memoVersions.id, by: userName(employees) })
    .from(memoVersions)
    .innerJoin(users, eq(users.id, memoVersions.paperAddedBy))
    .leftJoin(employees, eq(employees.id, users.employeeId))
    .where(eq(memoVersions.memoId, id))
  const paperOf = (
    { id: versionId, paperAddedAt, paperPlace }: VersionRow,
    files: MemoFile[]
  ): SignedPaper | null =>
    paperAddedAt && {
      files,
      place: paperPlace,
      by: paperNames.find((one) => one.id === versionId)!.by,
      at: paperAddedAt.toISOString(),
    }
  const versionOf = (version: VersionRow): MemoVersion => {
    const filesOf = (kind: string): MemoFile[] =>
      versionFiles
        .filter((one) => one.versionId === version.id && one.kind === kind)
        .map(({ file }) => file)
    return {
      id: version.id,
      version: version.version,
      subject: version.subject,
      note: version.note,
      publishedAt: version.publishedAt?.toISOString() ?? null,
      outcome: version.outcome,
      kind: version.kind,
      paper: paperOf(version, filesOf("paper")),
      word: isInitiator ? (filesOf("word").at(-1) ?? null) : null,
      pdf: filesOf("pdf").at(-1) ?? null,
      attachments: filesOf("attachment"),
      steps: steps
        .filter(({ versionId }) => versionId === version.id)
        .map(stepOf),
    }
  }
  const startedFrom = async () => {
    if (!isInitiator || memo.status !== "draft" || !memo.firstWordId)
      return null
    const [from] = await db
      .select({ template: memoTemplates.subject, memo: earlier.number })
      .from(memos)
      .leftJoin(memoTemplates, eq(memoTemplates.id, memos.templateId))
      .leftJoin(earlier, eq(earlier.id, memos.earlierId))
      .where(eq(memos.id, id))
    return {
      ...from,
      hasSameText: versionFiles.some(
        ({ kind, file }) => kind === "word" && file.id === memo.firstWordId
      ),
    }
  }
  const versionNumbers = new Map(versions.map((one) => [one.id, one.version]))
  const isOpen = memo.status === "waiting" || isInPreparation(memo.status)
  const isOnPaper = memo.status === "paper"
  const answered = steps.some(
    ({ versionId, position, signedAt }) =>
      versionId === latest?.id && position > 0 && signedAt !== null
  )
  return {
    id,
    number: memo.number,
    subject: memo.subject,
    status: memo.status,
    kind: (latest ?? draft)?.kind ?? "sign",
    version: latest?.version ?? 1,
    initiator: link(person(memo.initiatorId)),
    waitsFor: next ? link(person(next.employeeId)) : null,
    at: memo.changedAt.toISOString(),
    isMine: isInitiator,
    isMyTurn: next?.employeeId === actor.employeeId,
    isApprover,
    needsOther: isInitiator && !!next && person(next.employeeId).isGone,
    hasNews: false,
    versions: versions.map(versionOf),
    copied: copies.map((copy) => link(person(copy.id))),
    events: events.flatMap(({ versionId, at, from, to, ...event }) => {
      const version = versionNumbers.get(versionId)
      // Someone with a copy sees only the version that was approved.
      return version === undefined
        ? []
        : [{ ...event, from, to, version, at: at.toISOString() }]
    }),
    canPrepare: isInitiator && draft !== undefined,
    canTakeBack:
      isInitiator && (isOnPaper || (memo.status === "waiting" && !answered)),
    canCancel:
      isInitiator && (isOnPaper || (isOpen && memo.status !== "draft")),
    canReplace: isInitiator && memo.status === "waiting",
    canChangeCopied: isInitiator && memo.status !== "cancelled",
    canAddPaper: canAddPaper(found),
    canReview,
    canMark: (isInitiator || isApprover) && isOpen && memo.status !== "draft",
    readAt: readAt.toISOString(),
    isTemplate: memo.isTemplate,
    startedFrom: await startedFrom(),
  }
}
