import { randomBytes, randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { and, eq, isNull, ne, sql } from "drizzle-orm"

import { encryptFile, fingerprintOf } from "../shared/file-encryption"
import { typeOfName } from "../shared/files"
import {
  memoNumber,
  type MemoBox,
  type MemoKind,
  type MemoMarkShape,
  type MemoStatus,
} from "../shared/memos"
import type { Database } from "../worker/database"
import { encrypt } from "../worker/encryption"
import { placeOfFile, type Files } from "../worker/files"
import { startNextVersion } from "../worker/memo-changes"
import { placeOfSignature } from "../worker/signatures"
import {
  activityLog,
  employees,
  files,
  memoCopies,
  memoEvents,
  memoFiles,
  memoMarks,
  memoNumbers,
  memoReplies,
  memos,
  memoSteps,
  memoTemplateFiles,
  memoTemplates,
  memoTemplateSteps,
  memoVersions,
  signatures,
  userRoles,
  users,
} from "./schema"

// Made-up memos for the test site: one that waits for the owner's
// signature, one of the owner's own that came back, and one that is approved.
// Then one that the owner only approves, and one of theirs to sign on paper.
// Their files are in db/samples. The signatures are only scribbles.

type Step = {
  /** The employee number of one of the first made-up people. 0: the owner. */
  who: number
  role: string
  /** When they signed, in days from today. */
  signed?: number
  returned?: { day: number; reason: string }
}
type Mark = {
  who: number
  day: number
  shape: MemoMarkShape
  text: string
  reply?: { who: number; text: string }
  isResolved?: true
}
type SampleMemo = {
  subject: string
  pdf: string
  word?: string
  status: Extract<MemoStatus, "waiting" | "returned" | "paper" | "approved">
  /** Without it, people sign in the app. */
  kind?: MemoKind
  /** The first is the initiator. */
  steps: Step[]
  /** From the left, one for each step. Only for signatures in the app. */
  boxes?: MemoBox[]
  copied?: number[]
  marks: Mark[]
}

const boxes = (
  lefts: number[],
  { y, width, height }: Omit<MemoBox, "page" | "x">
): MemoBox[] => lefts.map((x) => ({ page: 1, x, y, width, height }))
const aboveLines = boxes([0.093, 0.383, 0.672], {
  y: 0.765,
  width: 0.235,
  height: 0.1,
})

const sampleMemos: SampleMemo[] = [
  {
    subject: "Fire safety training for every floor",
    pdf: "memo-training.pdf",
    status: "approved",
    steps: [
      { who: 6, role: "Prepared by", signed: -9 },
      { who: 5, role: "Recommended by", signed: -8 },
      { who: 8, role: "Approved by", signed: -6 },
    ],
    boxes: aboveLines,
    copied: [0],
    marks: [],
  },
  {
    subject: "Approval to buy two printers",
    pdf: "memo-printers.pdf",
    word: "../../e2e/made-up-memo.docx",
    status: "returned",
    steps: [
      { who: 0, role: "Prepared by", signed: -4 },
      {
        who: 8,
        role: "Checked by",
        returned: {
          day: -3,
          reason: "Please add how long the guarantee is, then I can sign.",
        },
      },
      { who: 5, role: "Approved by" },
    ],
    boxes: boxes([0.12, 0.405, 0.69], { y: 0.8, width: 0.2, height: 0.09 }),
    marks: [
      {
        who: 8,
        day: -3,
        shape: { kind: "comment", spot: { x: 0.6, y: 0.405 } },
        text: "Does this price include the guarantee?",
      },
      {
        who: 5,
        day: -3,
        shape: { kind: "comment", spot: { x: 0.5, y: 0.448 } },
        text: "Can our own IT do this?",
        reply: { who: 0, text: "No, the supplier has to do it." },
        isResolved: true,
      },
    ],
  },
  {
    subject: "Twelve chairs for the training room",
    pdf: "memo-chairs.pdf",
    status: "waiting",
    steps: [
      { who: 6, role: "Prepared by", signed: -1 },
      { who: 5, role: "Checked by", signed: 0 },
      { who: 0, role: "Approved by" },
    ],
    boxes: aboveLines,
    marks: [
      {
        who: 5,
        day: 0,
        shape: {
          kind: "highlight",
          areas: [{ x: 0.093, y: 0.246, width: 0.803, height: 0.017 }],
        },
        text: "They can also deliver on Saturday, when the room is empty.",
      },
    ],
  },
]

/** Added later than the others, so they have a run of their own. */
const memosOfOtherKinds: SampleMemo[] = [
  {
    subject: "Drinking water for the second floor",
    pdf: "memo-chairs.pdf",
    kind: "approve",
    status: "waiting",
    steps: [
      { who: 6, role: "Prepared by", signed: -1 },
      { who: 8, role: "Checked by", signed: 0 },
      { who: 0, role: "Approved by" },
    ],
    marks: [],
  },
  {
    subject: "Fire safety plan for the audit",
    pdf: "memo-training.pdf",
    kind: "paper",
    status: "paper",
    steps: [
      { who: 0, role: "Prepared by", signed: -2 },
      { who: 5, role: "Checked by", signed: -1 },
      { who: 8, role: "Approved by", signed: 0 },
    ],
    marks: [],
  },
]

/** Runs once. Returns false if there are memos, or no place for their files. */
export async function addMemos(
  db: Database,
  today: string,
  storage: Files | null
): Promise<boolean> {
  if (!storage || (await db.$count(memoNumbers)) > 0) return false
  return addAll(db, today, storage, sampleMemos)
}

/** Also runs once, because nobody can remove a memo that was published. */
export async function addMemosOfOtherKinds(
  db: Database,
  today: string,
  storage: Files | null
): Promise<boolean> {
  const there = await db.$count(memoVersions, ne(memoVersions.kind, "sign"))
  if (!storage || there > 0) return false
  return addAll(db, today, storage, memosOfOtherKinds)
}

async function addAll(
  db: Database,
  today: string,
  storage: Files,
  all: SampleMemo[]
): Promise<boolean> {
  const people = await findPeople(db)
  if (!people) return false

  await db.transaction(async (tx) => {
    // The log is only read, so what is long ago can come later in it.
    for (const memo of all) {
      await addMemo(tx, storage, people, today, memo)
    }
  })
  return true
}

/**
 * One template to start memos from. Runs once: after that, the log says that
 * there was one, also if someone deleted it.
 */
export async function addMemoTemplate(
  db: Database,
  storage: Files | null
): Promise<boolean> {
  const action = "memo_template.added"
  const earlier = await db.$count(activityLog, eq(activityLog.action, action))
  if (!storage || earlier > 0) return false
  const people = await findPeople(db)
  if (!people) return false

  await db.transaction(async (tx) => {
    const subject = "Approval to buy equipment"
    const [own, ...others] = boxes([0.12, 0.405, 0.69], {
      y: 0.8,
      width: 0.2,
      height: 0.09,
    })
    const { userId } = people(0)
    const [{ templateId }] = await tx
      .insert(memoTemplates)
      .values({ ...own, subject, role: "Prepared by", changedBy: userId })
      .returning({ templateId: memoTemplates.id })
    await tx.insert(memoTemplateSteps).values(
      [
        { who: 8, role: "Checked by" },
        { who: 5, role: "Approved by" },
      ].map(({ who, role }, index) => ({
        ...others[index],
        templateId,
        position: index + 1,
        employeeId: people(who).id,
        role,
      }))
    )
    for (const [kind, sample] of [
      ["word", "../../e2e/made-up-memo.docx"],
      ["pdf", "memo-printers.pdf"],
    ] as const) {
      const name = `${subject}.${kind === "pdf" ? "pdf" : "docx"}`
      const { id } = await store(tx, storage, userId, sample, name)
      const pages = kind === "pdf" ? 1 : null
      await tx
        .insert(memoTemplateFiles)
        .values({ templateId, fileId: id, kind, pages })
    }
    await tx.insert(activityLog).values({
      actorId: userId,
      action,
      details: { id: templateId, field: subject },
    })
  })
  return true
}

type Person = { id: string; userId: string }
type People = (who: number) => Person

/** Nobody may be missing, or the memos would make no sense. */
async function findPeople(db: Database): Promise<People | null> {
  const rows = await db
    .select({ number: employees.number, id: employees.id, userId: users.id })
    .from(employees)
    .innerJoin(users, eq(users.employeeId, employees.id))
    .where(isNull(users.disabledAt))
  const [owner] = await db
    .select({ id: employees.id, userId: users.id })
    .from(users)
    .innerJoin(userRoles, eq(userRoles.userId, users.id))
    .innerJoin(employees, eq(employees.id, users.employeeId))
    .where(and(eq(userRoles.role, "hr"), isNull(users.disabledAt)))
    .orderBy(employees.number)
    .limit(1)
  const found = (who: number) =>
    who === 0 ? owner : rows.find(({ number }) => number === who)
  if (![0, 5, 6, 8].every(found)) return null
  return (who) => found(who)!
}

/** During office hours, and always one after another. */
const momentOn = (today: string, day: number, minutes: number) =>
  new Date(
    Date.parse(`${today}T03:00:00Z`) + (day * 24 * 60 + minutes) * 60_000
  )

const sampleFile = (name: string) =>
  readFile(join(import.meta.dirname, "samples", name))

async function addMemo(
  tx: Database,
  storage: Files,
  people: People,
  today: string,
  memo: SampleMemo
) {
  const { steps, status, subject, kind = "sign" } = memo
  const initiator = people(steps[0].who)
  const publishedAt = momentOn(today, steps[0].signed!, 0)
  const answers = steps.map(({ signed, returned }, index) => {
    const day = signed ?? returned?.day
    return day === undefined ? null : momentOn(today, day, index * 20)
  })
  const last = answers.findLast((answer) => answer !== null)!

  const year = publishedAt.getUTCFullYear()
  const [{ count }] = await tx
    .insert(memoNumbers)
    .values({ year, last: 1 })
    .onConflictDoUpdate({
      target: memoNumbers.year,
      set: { last: sql`${memoNumbers.last} + 1` },
    })
    .returning({ count: memoNumbers.last })
  const [{ memoId }] = await tx
    .insert(memos)
    .values({
      number: memoNumber(year, count),
      subject,
      status,
      initiatorId: initiator.id,
      createdAt: publishedAt,
      changedAt: last,
    })
    .returning({ memoId: memos.id })
  const [{ versionId }] = await tx
    .insert(memoVersions)
    .values({
      memoId,
      version: 1,
      subject,
      kind,
      publishedAt,
      outcome: status === "waiting" || status === "paper" ? null : status,
    })
    .returning({ versionId: memoVersions.id })

  const addTo = async (kind: "pdf" | "word", name: string) => {
    const { id, fingerprint } = await store(
      tx,
      storage,
      initiator.userId,
      name,
      `${subject}.${kind === "pdf" ? "pdf" : "docx"}`
    )
    await tx
      .insert(memoFiles)
      .values({ versionId, fileId: id, kind, pages: kind === "pdf" ? 1 : null })
    return fingerprint
  }
  const signedFingerprint = await addTo("pdf", memo.pdf)
  if (memo.word) await addTo("word", memo.word)

  for (const [position, { who, role, signed, returned }] of steps.entries()) {
    const { id, userId } = people(who)
    await tx.insert(memoSteps).values({
      versionId,
      position,
      employeeId: id,
      role,
      ...memo.boxes?.[position],
      ...(signed !== undefined && {
        signedAt: answers[position],
        signatureId:
          kind === "sign" ? await signatureOf(tx, storage, id, position) : null,
        signedFingerprint,
      }),
      ...(returned && {
        returnedAt: answers[position],
        reason: returned.reason,
      }),
    })
    if (signed === undefined && !returned) continue
    await tx.insert(memoEvents).values({
      memoId,
      versionId,
      userId,
      kind: returned
        ? "returned"
        : position === 0
          ? "published"
          : kind === "sign"
            ? "signed"
            : "approved",
      message: returned?.reason,
      at: answers[position]!,
    })
  }
  for (const who of memo.copied ?? []) {
    await tx.insert(memoCopies).values({ memoId, employeeId: people(who).id })
  }
  for (const [index, mark] of memo.marks.entries()) {
    const at = momentOn(today, mark.day, 5 + index)
    const [{ markId }] = await tx
      .insert(memoMarks)
      .values({
        memoId,
        versionId,
        page: 1,
        shape: mark.shape,
        text: mark.text,
        userId: people(mark.who).userId,
        createdAt: at,
        sharedAt: at,
        number: index + 1,
        ...(mark.isResolved && {
          resolvedAt: at,
          resolvedBy: people(mark.who).userId,
        }),
      })
      .returning({ markId: memoMarks.id })
    if (mark.reply) {
      await tx.insert(memoReplies).values({
        markId,
        userId: people(mark.reply.who).userId,
        text: mark.reply.text,
        at,
      })
    }
  }
  if (status === "returned") {
    await startNextVersion(
      tx,
      { id: memoId, initiatorId: initiator.id },
      { id: versionId, version: 1, subject, kind }
    )
  }
}

/** Encrypts and sends a file, as a browser would. */
async function store(
  tx: Database,
  { store, secret }: Files,
  addedBy: string,
  sample: string,
  name: string
) {
  const content = Uint8Array.from(await sampleFile(sample))
  const id = randomUUID()
  const key = randomBytes(32).toString("base64")
  const encrypted = await encryptFile(key, content.buffer)
  const { ok, status } = await fetch(
    await store.uploadAddress(id, encrypted.length),
    { method: "PUT", body: encrypted }
  )
  if (!ok) throw new Error(`The storage answered ${status}`)
  const fingerprint = await fingerprintOf(content.buffer)
  await tx.insert(files).values({
    id,
    name,
    type: typeOfName(name)!,
    size: content.length,
    fingerprint,
    keyEncrypted: await encrypt(secret, placeOfFile(id), key),
    addedBy,
    storedAt: new Date(),
  })
  return { id, fingerprint }
}

/**
 * Kept as one that was replaced, so that everyone still adds their own when
 * they first sign.
 */
async function signatureOf(
  tx: Database,
  { secret }: Files,
  employeeId: string,
  position: number
): Promise<string> {
  const [there] = await tx
    .select({ id: signatures.id })
    .from(signatures)
    .where(eq(signatures.employeeId, employeeId))
    .limit(1)
  if (there) return there.id
  const image = await sampleFile(`signature-${position + 1}.png`)
  const id = randomUUID()
  await tx.insert(signatures).values({
    id,
    employeeId,
    imageEncrypted: await encrypt(
      secret,
      placeOfSignature(id),
      `data:image/png;base64,${image.toString("base64")}`
    ),
    replacedAt: new Date(),
  })
  return id
}
