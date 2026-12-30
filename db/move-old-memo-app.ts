import { randomBytes } from "node:crypto"
import { PDFDocument } from "@cantoo/pdf-lib"
import { and, eq, inArray, isNull, sql } from "drizzle-orm"

import { encryptFile } from "../shared/file-encryption"
import { fileTypes, typeOfName } from "../shared/files"
import {
  longestSubject,
  memoNumber,
  type MemoBox,
  type MemoEventKind,
  type MemoOutcome,
  type MemoStatus,
} from "../shared/memos"
import type { AuthService } from "../worker/auth-service"
import type { Database } from "../worker/database"
import { encrypt } from "../worker/encryption"
import { placeOfFile, type Files } from "../worker/files"
import { startNextVersion } from "../worker/memo-changes"
import { currentSignature, placeOfSignature } from "../worker/signatures"
import {
  hashOf,
  newIdOf,
  type OldApp,
  type OldMemo,
  type OldPlace,
  type OldVersion,
} from "./old-memo-app"
import { movePassword } from "./old-passwords"
import { inkOfPicture } from "./old-signature"
import {
  activityLog,
  employees,
  files,
  memoEvents,
  memoFiles,
  memoNumbers,
  memos,
  memoSteps,
  memoVersions,
  memoViews,
  signatures,
  users,
} from "./schema"

// Brings the people, signatures and memos of the old memo app here. It can run
// again: what is here already stays as it is. Nobody gets an email or news
// about it. Comments on the pages stay behind. See docs/old-memo-app.md.

/** Something the owner has to solve first. Its message has no personal data. */
export class CannotMove extends Error {}

export type Moved = {
  logins: number
  signatures: number
  memos: number
  /** Were here from an earlier run. */
  memosBefore: number
  /** Drafts that were put away and never sent to anyone. */
  memosLeftOut: number
  /** Of a type that can't be added here. The PDF of the memo shows them. */
  attachmentsLeftOut: number
}

export const movedAction = "old_memo.moved"
/** Only on the test site, see db/old-memo-trial.ts. */
export const removedAction = "old_memo.removed"

/**
 * The new IDs of all memos that an earlier run moved, also of those that their
 * writer has deleted here since then.
 */
export async function movedMemos(db: Database): Promise<string[]> {
  const id = sql<string>`${activityLog.details} ->> 'id'`
  const isMoved = eq(activityLog.action, movedAction)
  const rows = await db
    .select({ id })
    .from(activityLog)
    .where(inArray(activityLog.action, [movedAction, removedAction]))
    .groupBy(id)
    .having(sql`count(*) filter (where ${isMoved}) * 2 > count(*)`)
  return rows.map((row) => row.id)
}

type Person = { employeeId: string; userId: string }
/** By the ID of the old app. */
type People = Map<string, Person>

/** Ends a check, so that the database forgets all of it. */
class OnlyChecked extends Error {}

/** Everything that could stop the move, and what would come. Changes nothing. */
export async function checkOldApp(
  db: Database,
  { store, secret }: Files,
  old: OldApp
): Promise<Moved> {
  let moved: Moved | undefined
  const context = {
    store: { ...store, write: () => Promise.resolve() },
    secret,
  }
  try {
    await db.transaction(async (tx) => {
      moved = await moveOldApp(tx, context, old)
      throw new OnlyChecked()
    })
  } catch (error) {
    if (!(error instanceof OnlyChecked)) throw error
  }
  return moved!
}

/** Either everything comes, or nothing. */
export async function moveOldApp(
  db: Database,
  context: Files,
  old: OldApp
): Promise<Moved> {
  const moved: Moved = {
    logins: 0,
    signatures: 0,
    memos: 0,
    memosBefore: 0,
    memosLeftOut: 0,
    attachmentsLeftOut: 0,
  }
  await db.transaction(async (tx) => {
    const people = await findPeople(tx, old, moved)
    const move = new Move(tx, context, old, people, moved)
    const before = new Set(await movedMemos(tx))
    await move.ownSignatures()
    // All of them, so that nobody has to look for one after the other.
    const problems: string[] = []
    for (const [index, memo] of old.memos.entries()) {
      try {
        await move.memo(memo, before)
      } catch (error) {
        if (!(error instanceof CannotMove)) throw error
        problems.push(
          `Memo ${index + 1} of ${old.memos.length}, from the oldest: ${error.message}`
        )
      }
    }
    if (problems.length > 0) throw new CannotMove(problems.join(" "))
  })
  return moved
}

/** Not a draft that was put away before anyone else saw it. */
export const wasNeeded = ({ status, versions }: OldMemo) =>
  status !== "archived" || versions.some(({ publishedAt }) => publishedAt)

/** Whoever a memo or a signature belongs to, by the ID of the old app. */
export const neededPeople = (old: OldApp) =>
  new Set([
    ...old.people.filter(({ signature }) => signature).map(({ id }) => id),
    ...old.memos.filter(wasNeeded).flatMap(peopleOf),
  ])

/** Its writer, and everyone who was asked to sign one of its versions. */
export const peopleOf = ({ createdBy, versions }: OldMemo) => [
  createdBy,
  ...versions.flatMap(({ steps }) => steps.map(({ userId }) => userId)),
]

/** All of them need a record here. */
async function findPeople(
  tx: Database,
  old: OldApp,
  moved: Moved
): Promise<People> {
  const needed = neededPeople(old)
  const records = await tx
    .select({
      id: employees.id,
      email: employees.companyEmail,
      userId: users.id,
    })
    .from(employees)
    .leftJoin(users, eq(users.employeeId, employees.id))
  const people: People = new Map()
  let missing = 0
  for (const id of needed) {
    const email = old.people.find((person) => person.id === id)?.email
    const record = records.find(
      (one) => one.email?.toLowerCase() === email?.toLowerCase()
    )
    if (!email || !record?.email) {
      missing++
      continue
    }
    let { userId } = record
    if (!userId) {
      const [taken] = await tx
        .select({ employeeId: users.employeeId })
        .from(users)
        .where(sql`lower(${users.email}) = lower(${record.email})`)
      if (taken) {
        throw new CannotMove(
          "Someone's address belongs to a login without their record. Choose Give a login for them under Users first."
        )
      }
      const [user] = await tx
        .insert(users)
        .values({ employeeId: record.id, email: record.email })
        .returning({ id: users.id })
      userId = user.id
      await tx
        .insert(activityLog)
        .values({ action: "user.invited", employeeId: record.id })
      moved.logins++
    }
    people.set(id, { employeeId: record.id, userId })
  }
  if (missing > 0) {
    throw new CannotMove(
      `${missing} of ${needed.size} people have no record with the same company email. Add them under Employees first.`
    )
  }
  return people
}

type Signing = {
  userId: string
  box: MemoBox | null
  signedAt: Date | null
  returnedAt: Date | null
  reason: string | null
  signatureId: string | null
}

class Move {
  private readonly tx: Database
  private readonly context: Files
  private readonly old: OldApp
  private readonly people: People
  private readonly moved: Moved

  constructor(
    tx: Database,
    context: Files,
    old: OldApp,
    people: People,
    moved: Moved
  ) {
    this.tx = tx
    this.context = context
    this.old = old
    this.people = people
    this.moved = moved
  }

  /** The one that each person signs with, unless they have one here. */
  async ownSignatures() {
    for (const { id, signature } of this.old.people) {
      if (!signature) continue
      const { employeeId } = this.people.get(id)!
      if (await currentSignature(this.tx, employeeId)) continue
      const picture = await this.read(signature.file, null)
      // It came before, and they have removed it since.
      const newId = signatureIdOf(employeeId, picture)
      if ((await this.tx.$count(signatures, eq(signatures.id, newId))) > 0) {
        continue
      }
      await this.signature(id, picture, signature.at, true)
      this.moved.signatures++
    }
  }

  async memo(old: OldMemo, before: Set<string>) {
    const id = newIdOf("memo", old.id)
    if (before.has(id)) {
      this.moved.memosBefore++
      return
    }
    const published = old.versions.filter(({ publishedAt }) => publishedAt)
    const latest = published.at(-1)
    const isArchived = old.status === "archived"
    if (!wasNeeded(old)) {
      this.moved.memosLeftOut++
      return
    }
    const draft = isArchived
      ? undefined
      : old.versions.findLast(({ publishedAt }) => !publishedAt)
    const latestOutcome =
      latest && (isArchived ? "cancelled" : outcomeOf(latest))
    const status: MemoStatus = !latest ? "draft" : (latestOutcome ?? "waiting")
    if (!latest && !draft) throw new CannotMove("It has no version.")

    const initiator = this.people.get(old.createdBy)!
    const subject = old.name.trim().slice(0, longestSubject)
    await this.tx.insert(memos).values({
      id,
      number: latest
        ? await this.number(published[0].publishedAt!.getUTCFullYear())
        : null,
      subject,
      status,
      initiatorId: initiator.employeeId,
      createdAt: old.createdAt,
      changedAt: old.createdAt,
    })

    for (const [index, version] of published.entries()) {
      await this.version(old, subject, version, {
        number: index + 1,
        outcome: version === latest ? latestOutcome! : outcomeOf(version),
        goesOn:
          version === latest &&
          !draft &&
          status !== "approved" &&
          status !== "cancelled",
      })
    }
    if (draft) {
      await this.version(old, subject, draft, {
        number: published.length + 1,
        outcome: null,
        goesOn: true,
      })
    } else if (status === "returned" || status === "taken_back") {
      await startNextVersion(
        this.tx,
        { id, initiatorId: initiator.employeeId },
        {
          id: newIdOf("version", latest!.id),
          version: published.length,
          subject,
          kind: "sign",
        }
      )
    }

    await this.tx
      .update(memos)
      .set({
        changedAt: sql`coalesce((select max(${memoEvents.at}) from ${memoEvents} where ${memoEvents.memoId} = ${id}), ${memos.createdAt})`,
      })
      .where(eq(memos.id, id))
    await this.markSeen(id, old)
    await this.tx
      .insert(activityLog)
      .values({ action: movedAction, details: { id } })
    this.moved.memos++
  }

  /** So that old memos aren't shown to anyone as news. */
  private async markSeen(memoId: string, old: OldMemo) {
    const ids = new Set(peopleOf(old))
    await this.tx.insert(memoViews).values(
      [...ids].map((id) => ({
        memoId,
        userId: this.people.get(id)!.userId,
        seenAt: new Date(),
      }))
    )
  }

  private async number(year: number) {
    const [{ last }] = await this.tx
      .insert(memoNumbers)
      .values({ year, last: 1 })
      .onConflictDoUpdate({
        target: memoNumbers.year,
        set: { last: sql`${memoNumbers.last} + 1` },
      })
      .returning({ last: memoNumbers.last })
    return memoNumber(year, last)
  }

  private async version(
    memo: OldMemo,
    subject: string,
    old: OldVersion,
    {
      number,
      outcome,
      goesOn,
    }: {
      number: number
      outcome: MemoOutcome | null
      /** Someone can still work on it, or on a copy of it. */
      goesOn: boolean
    }
  ) {
    const memoId = newIdOf("memo", memo.id)
    const versionId = newIdOf("version", old.id)
    const { publishedAt } = old
    await this.tx.insert(memoVersions).values({
      id: versionId,
      memoId,
      version: number,
      subject,
      publishedAt,
      outcome,
    })

    const addedBy = this.people.get(memo.createdBy)!.userId
    const add = async (
      kind: "word" | "pdf" | "attachment",
      file: { id: string; name: string; content: Uint8Array<ArrayBuffer> },
      pages: number | null = null
    ) => {
      const fileId = await this.file(addedBy, file)
      if (!fileId) return
      await this.tx.insert(memoFiles).values({ versionId, fileId, kind, pages })
    }

    const document = await this.old.read(old.file)
    // Someone never opened the empty document of a draft, or sent only what
    // they attached to it. The old app then has no file, and its PDF has all.
    if (!document && publishedAt && !old.wasNeverSaved) {
      throw new CannotMove(
        old.wasNeverSaved === null
          ? "Its document is missing, and may never have been saved."
          : "Its document is missing."
      )
    }
    const end = old.file.split(".").at(-1)!
    if (end !== "docx" && goesOn) {
      throw new CannotMove(
        `Its document is a .${end} file, and only Word files can go on here. Finish it or archive it in the old app first.`
      )
    }
    if (document) {
      await add(end === "docx" ? "word" : "attachment", {
        id: `document/${old.id}`,
        name: `${subject}.${end}`,
        content: document,
      })
    }
    for (const { id, name, file, mimeType } of old.attachments) {
      const content = await this.read(file, null)
      const known = nameWithType(name, mimeType)
      if (!known && !publishedAt) {
        throw new CannotMove(
          "A draft has an attachment of a type that can't be added here. Save it as another type in the old app first."
        )
      }
      await add("attachment", {
        id: `attachment/${id}`,
        name: known ?? name,
        content,
      })
    }

    const signings = await this.signings(memo, old)
    let fingerprint: string | null = null
    if (publishedAt) {
      const { content, boxes, pages } = await this.pages(old, signings)
      for (const [index, box] of boxes.entries()) signings[index].box = box
      fingerprint = old.reviewHash ?? hashOf(content)
      const name = `${subject}.pdf`
      await add("pdf", { id: `pdf/${old.id}`, name, content }, pages)
    }
    await this.tx.insert(memoSteps).values(
      signings.map(({ userId, box, ...signing }, position) => ({
        ...signing,
        ...box,
        versionId,
        position,
        employeeId: this.people.get(userId)!.employeeId,
        signedFingerprint: signing.signedAt && fingerprint,
      }))
    )
    if (publishedAt) await this.events(memo, old, outcome)
  }

  /** The writer first, as here. */
  private async signings(memo: OldMemo, old: OldVersion): Promise<Signing[]> {
    const open = { box: null, returnedAt: null, reason: null }
    const own: Signing = {
      ...open,
      userId: memo.createdBy,
      signedAt: old.publishedAt,
      signatureId: await this.snapshot(memo.createdBy, old, old.publishedAt),
    }
    const others: Signing[] = []
    for (const step of old.steps) {
      // Here, nobody approves what they wrote themselves.
      if (!old.publishedAt && step.userId === memo.createdBy) continue
      const hasSigned = step.status === "approved"
      const hasReturned = step.status === "returned"
      others.push({
        userId: step.userId,
        box: null,
        signedAt: hasSigned ? step.changedAt : null,
        returnedAt: hasReturned ? step.changedAt : null,
        reason: hasReturned ? textOf(step.comment) : null,
        signatureId: hasSigned
          ? await this.snapshot(step.userId, step, step.signedAt)
          : null,
      })
    }
    return [own, ...others]
  }

  /**
   * The PDF that people signed. The last approval replaced it with a copy that
   * has the signatures in it, so nothing may be drawn on that one again.
   */
  private async pages(old: OldVersion, signings: Signing[]) {
    const content = await this.old.read(`memoReviews/${old.id}.pdf`)
    if (!content) throw new CannotMove("Its PDF is missing.")
    const hash = hashOf(content)
    const isFinal = old.finalHash !== null && hash === old.finalHash
    if (old.approvedAt && !isFinal) {
      throw new CannotMove(
        "Its signed PDF isn't ready. Open the PDF once in the old app, then try again."
      )
    }
    if (!isFinal && old.reviewHash !== null && hash !== old.reviewHash) {
      throw new CannotMove("Its PDF is not the one that people signed.")
    }

    const document = await PDFDocument.load(content, {
      password: "",
      updateMetadata: false,
    })
    const pages = document.getPages()
    if (isFinal) {
      return { content, pages: pages.length, boxes: signings.map(() => null) }
    }
    const isWaiting =
      !old.returnedAt && !old.archivedAt && old.approvedAt === null
    const places = [old.places, ...old.steps.map((step) => step.places)]
    const boxes = places.map((all, index): MemoBox | null => {
      const [place, ...more] = all ?? []
      if (more.length > 0 && isWaiting) {
        throw new CannotMove(
          "Someone signs it in more than one place. Finish it in the old app first."
        )
      }
      const { signedAt, signatureId } = signings[index]
      if (!place || (signedAt && !signatureId)) return null
      const page = pages.at(place.page)
      if (!page) throw new CannotMove("A signature is behind its last page.")
      return boxOf(place, page.getCropBox(), page.getRotation().angle)
    })
    return { content, pages: pages.length, boxes }
  }

  private async events(
    memo: OldMemo,
    old: OldVersion,
    outcome: MemoOutcome | null
  ) {
    const all: {
      userId: string
      kind: MemoEventKind
      at: Date
      message?: string | null
    }[] = [
      { userId: memo.createdBy, kind: "published", at: old.publishedAt! },
      ...old.steps
        .filter(({ status }) => status !== "pending")
        .map(({ userId, status, changedAt: at, comment }) => ({
          userId,
          kind:
            status === "approved" ? ("signed" as const) : ("returned" as const),
          at,
          message: comment,
        })),
    ]
    if (old.returnedAt && !all.some(({ kind }) => kind === "returned")) {
      all.push({
        userId: memo.createdBy,
        kind: "taken_back",
        at: old.returnedAt,
        message: old.comment,
      })
    }
    if (outcome === "cancelled") {
      const putAway = memo.versions.findLast((one) => one.archivedAt)
      all.push({
        userId: memo.createdBy,
        kind: "cancelled",
        at: putAway?.archivedAt ?? old.publishedAt!,
        message: putAway?.archiveComment,
      })
    }
    all.sort((one, other) => one.at.getTime() - other.at.getTime())
    await this.tx.insert(memoEvents).values(
      all.map(({ userId, message, ...event }) => ({
        ...event,
        message: textOf(message ?? null),
        memoId: newIdOf("memo", memo.id),
        versionId: newIdOf("version", old.id),
        userId: this.people.get(userId)!.userId,
      }))
    )
  }

  /** The picture that they signed this version with. */
  private async snapshot(
    oldUserId: string,
    old: { signatureFile: string | null; signatureHash: string | null },
    at: Date | null
  ) {
    if (!old.signatureFile || !at) return null
    const picture = await this.read(old.signatureFile, old.signatureHash)
    return this.signature(oldUserId, picture, at, false)
  }

  /** The same picture is saved once for each person. */
  private async signature(
    oldUserId: string,
    picture: Uint8Array,
    createdAt: Date,
    isCurrent: boolean
  ): Promise<string> {
    const { employeeId } = this.people.get(oldUserId)!
    const id = signatureIdOf(employeeId, picture)
    if ((await this.tx.$count(signatures, eq(signatures.id, id))) > 0) return id
    const ink = await inkOfPicture(picture)
    if (!ink) throw new CannotMove("A signature is an empty picture.")
    await this.tx.insert(signatures).values({
      id,
      employeeId,
      imageEncrypted: await encrypt(
        this.context.secret,
        placeOfSignature(id),
        `data:image/png;base64,${Buffer.from(ink).toString("base64")}`
      ),
      createdAt,
      replacedAt: isCurrent ? null : new Date(),
    })
    return id
  }

  /** Versions can share a file. Gives null if it can't be added here. */
  private async file(
    addedBy: string,
    {
      id: oldId,
      name,
      content,
    }: { id: string; name: string; content: Uint8Array<ArrayBuffer> }
  ): Promise<string | null> {
    const type = typeOfName(name)
    if (!type) {
      this.moved.attachmentsLeftOut++
      return null
    }
    const id = newIdOf("file", oldId)
    if ((await this.tx.$count(files, eq(files.id, id))) > 0) return id
    const key = randomBytes(32).toString("base64")
    await this.context.store.write(id, await encryptFile(key, content.buffer))
    await this.tx.insert(files).values({
      id,
      name,
      type,
      size: content.length,
      fingerprint: hashOf(content),
      keyEncrypted: await encrypt(this.context.secret, placeOfFile(id), key),
      addedBy,
      storedAt: new Date(),
    })
    return id
  }

  private async read(key: string, hash: string | null) {
    const content = await this.old.read(key)
    if (!content) throw new CannotMove(`A file is missing in ${folderOf(key)}.`)
    if (hash && hashOf(content) !== hash) {
      throw new CannotMove(`A file was changed in ${folderOf(key)}.`)
    }
    return content
  }
}

const signatureIdOf = (employeeId: string, picture: Uint8Array) =>
  newIdOf("signature", `${employeeId}/${hashOf(picture)}`)

/** The old app also took names without an ending. */
function nameWithType(name: string, mimeType: string): string | null {
  if (typeOfName(name)) return name
  const end = Object.entries(fileTypes).find(([type]) => type === mimeType)?.[1]
  return end ? `${name}.${end}` : null
}

const folderOf = (key: string) => key.split("/")[0]

/** Empty words say nothing. */
const textOf = (text: string | null) => text?.trim() || null

const outcomeOf = (old: OldVersion): MemoOutcome | null => {
  if (old.approvedAt) return "approved"
  if (old.steps.some(({ status }) => status === "returned")) return "returned"
  return old.returnedAt ? "taken_back" : null
}

/** From points of the page to shares of what people see of it. */
export function boxOf(
  place: OldPlace,
  seen: { x: number; y: number; width: number; height: number },
  angle: number
): MemoBox {
  const left = (place.x - seen.x) / seen.width
  const bottom = (place.y - seen.y) / seen.height
  const width = place.width / seen.width
  const height = place.height / seen.height
  const page = place.page + 1
  // A page can be stored on its side. People see it turned to the right.
  switch (((angle % 360) + 360) % 360) {
    case 90:
      return { page, x: bottom, y: left, width: height, height: width }
    case 180:
      return { page, x: 1 - left - width, y: bottom, width, height }
    case 270:
      return {
        page,
        x: 1 - bottom - height,
        y: 1 - left - width,
        width: height,
        height: width,
      }
    default:
      return { page, x: left, y: 1 - bottom - height, width, height }
  }
}

/**
 * Lets people sign in with the password they know. Leaves out everyone who
 * signed in here already. Gives how many moved, and how many have to set one.
 */
export async function movePasswords(
  db: Database,
  auth: Pick<AuthService, "createAccount">,
  old: OldApp,
  /** Where Neon keeps the accounts: beside the rest, except in a trial. */
  accounts: Database = db
): Promise<{ moved: number; failed: number }> {
  const result = { moved: 0, failed: 0 }
  const emails = old.people.map(({ email }) => email.toLowerCase())
  if (emails.length === 0) return result
  const waiting = await db
    .select({ id: users.id, email: users.email, name: employees.fullName })
    .from(users)
    .innerJoin(employees, eq(employees.id, users.employeeId))
    .where(
      and(
        isNull(users.authUserId),
        isNull(users.disabledAt),
        inArray(sql`lower(${users.email})`, emails)
      )
    )
  for (const { id, email, name } of waiting) {
    const hash = old.people.find(
      (person) => person.email.toLowerCase() === email.toLowerCase()
    )?.passwordHash
    if (!hash) {
      result.failed++
      continue
    }
    try {
      const authUserId = await movePassword(accounts, auth, {
        email,
        name,
        hash,
      })
      await db.update(users).set({ authUserId }).where(eq(users.id, id))
      result.moved++
    } catch {
      // They set one with an emailed code instead.
      result.failed++
    }
  }
  return result
}
