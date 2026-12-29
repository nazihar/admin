import { and, eq, gt, isNotNull, sql } from "drizzle-orm"

import {
  files,
  memoFiles,
  memos,
  memoVersions,
  users,
  wordLinks,
} from "../db/schema"
import {
  decryptFile,
  encryptFile,
  fingerprintOf,
} from "../shared/file-encryption"
import { largestInWord } from "../shared/files"
import type { WordState } from "../shared/memos"
import { findActor, requireAdmin } from "./actor"
import type { Database } from "./database"
import { decrypt, encrypt } from "./encryption"
import { isThere, newFileRow, placeOfFile, type Files } from "./files"
import { change, dropReplaced, requireDraft } from "./memo-changes"
import { findMemo, type Context, type FoundMemo } from "./memos"
import { Refusal } from "./refusal"
import {
  answer,
  answerSaved,
  describeFile,
  describeFolder,
  describeLock,
  sendContent,
  tokenIn,
  type DavLock,
} from "./webdav"

// Desktop Word opens the file of a draft at an address of our own and saves it
// there. It can't sign in, so the address has a long random key. The key works
// only for this one draft, in the name of the person who asked for it, and only
// while they may prepare it. A day after Word last used it, it ends.

const keyWorksFor = sql`interval '24 hours'`
const shortestLock = 60
const usualLock = 10 * 60
const longestLock = 60 * 60

type WordContext = Context & { files: Files }

/** The Word file of a version, once it is stored. */
async function wordOf(tx: Database, versionId: string) {
  const [file] = await tx
    .select({
      id: files.id,
      name: files.name,
      type: files.type,
      size: files.size,
      fingerprint: files.fingerprint,
      storedAt: files.storedAt,
      keyEncrypted: files.keyEncrypted,
    })
    .from(memoFiles)
    .innerJoin(files, eq(files.id, memoFiles.fileId))
    .where(
      and(
        eq(memoFiles.versionId, versionId),
        eq(memoFiles.kind, "word"),
        isThere
      )
    )
  return file && { ...file, storedAt: file.storedAt! }
}
type WordFile = NonNullable<Awaited<ReturnType<typeof wordOf>>>

const placeOfKey = (versionId: string) => `word_links/${versionId}`

const hashOf = (key: string) =>
  fingerprintOf(new TextEncoder().encode(key).buffer)

/** 128 bits, in letters that need no escape in an address. */
const newKey = () =>
  [...crypto.getRandomValues(new Uint8Array(16))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")

/** Word shows it as the title. It can't open longer or stranger addresses. */
export function nameInAddress(name: string): string {
  const plain = name.replace(/[^\p{L}\p{M}\p{N} ._()-]/gu, "_")
  const encoded = encodeURIComponent(plain)
  return encoded.length <= 120 ? encoded : "Memo.docx"
}

/** Gives the address to open in Word. The same one again for the same draft. */
export const openInWord = (
  context: WordContext,
  id: string
): Promise<{ path: string; state: WordState }> =>
  change(context, id, async (tx, found) => {
    const { id: versionId } = requireDraft(found)
    const { secret } = context.files
    const word = await wordOf(tx, versionId)
    if (!word) throw new Refusal("invalid", ["word"])
    if (word.size > largestInWord) throw new Refusal("invalid", ["size"])

    const { userId } = context.actor
    const place = placeOfKey(versionId)
    const [link] = await tx
      .select()
      .from(wordLinks)
      .where(eq(wordLinks.versionId, versionId))
    let key: string
    if (link?.userId === userId) {
      key = await decrypt(secret, place, link.keyEncrypted)
      await tx
        .update(wordLinks)
        .set({ usedAt: new Date() })
        .where(eq(wordLinks.versionId, versionId))
    } else {
      // Someone else prepares it now, such as after a handover.
      if (link) {
        await tx.delete(wordLinks).where(eq(wordLinks.versionId, versionId))
      }
      key = newKey()
      await tx.insert(wordLinks).values({
        versionId,
        userId,
        keyHash: await hashOf(key),
        keyEncrypted: await encrypt(secret, place, key),
      })
    }
    // So that nobody takes it for one that was started and left.
    await tx
      .update(memos)
      .set({ changedAt: new Date() })
      .where(eq(memos.id, id))
    return {
      path: `/api/word/${key}/${nameInAddress(word.name)}`,
      // What changes after this, Word did.
      state: await stateOf(tx, versionId),
    }
  })

/** What the page of the draft shows while someone works in Word. */
export async function getWordState(
  context: Context,
  id: string
): Promise<WordState> {
  const { draft } = await findMemo(context, id)
  if (!draft) throw new Refusal("not_found")
  return stateOf(context.db, draft.id)
}

async function stateOf(db: Database, versionId: string): Promise<WordState> {
  const [link] = await db
    .select({
      isOpen: sql<boolean>`coalesce(${wordLinks.lockedUntil} > now(), false)`,
      readAt: wordLinks.readAt,
      closedAt: wordLinks.closedAt,
      savedAt: wordLinks.savedAt,
      fileId: wordLinks.fileId,
    })
    .from(wordLinks)
    .where(eq(wordLinks.versionId, versionId))
  const word = link?.fileId ? await wordOf(db, versionId) : undefined
  return {
    isOpen: link?.isOpen ?? false,
    readAt: link?.readAt?.toISOString() ?? null,
    closedAt: link?.closedAt?.toISOString() ?? null,
    savedAt: link?.savedAt?.toISOString() ?? null,
    saved:
      word && word.id === link.fileId
        ? { id: word.id, name: word.name, type: word.type, size: word.size }
        : null,
  }
}

/**
 * From here on, Word can't save anymore, also if it still has it open. Tells
 * what it saved until then, because nothing knows that afterwards.
 */
export const closeWord = (context: Context, id: string): Promise<WordState> =>
  change(context, id, async (tx, found) => {
    const { id: versionId } = requireDraft(found)
    const last = await stateOf(tx, versionId)
    await tx.delete(wordLinks).where(eq(wordLinks.versionId, versionId))
    return { ...last, isOpen: false }
  })

type WordServices = { db: Database; files: Files; today: string }
type Link = typeof wordLinks.$inferSelect

/** The answer to whatever doesn't need the database, so that it can sleep. */
export function answerWithoutKey(
  { method }: Request,
  path: string
): Response | null {
  // Word asks this first, also about the folders above. It says nothing about
  // whether there is a file.
  if (method === "OPTIONS") return answer(200)
  return /^[0-9a-f]{32}(\/|$)/.test(path) ? null : answer(404)
}

/** Everything that Word asks at an address with a key. */
export async function answerWord(
  request: Request,
  path: string,
  services: WordServices
): Promise<Response> {
  const { method } = request
  const [key, name] = path.split("/")
  const { db, files: storage, today } = services
  const [found] = await db
    .select({
      link: wordLinks,
      memoId: memoVersions.memoId,
      authUserId: users.authUserId,
    })
    .from(wordLinks)
    .innerJoin(memoVersions, eq(memoVersions.id, wordLinks.versionId))
    .innerJoin(users, eq(users.id, wordLinks.userId))
    .where(
      and(
        eq(wordLinks.keyHash, await hashOf(key)),
        gt(wordLinks.usedAt, sql`now() - ${keyWorksFor}`)
      )
    )
  if (!found) return answer(404)
  const { link, memoId } = found

  try {
    const actor = found.authUserId
      ? await findActor(db, found.authUserId, today)
      : null
    if (!actor) throw new Refusal("not_allowed")
    const context = { db, files: storage, today, actor, memoId, link }
    checkDraft(context, await findMemo(context, memoId))
    const word = await wordOf(db, link.versionId)
    if (!word) return answer(404)

    // Only the file can be read and changed, not the folder it seems to be in.
    if (!name && method !== "PROPFIND") return answer(405)
    switch (method) {
      case "HEAD":
        return sendContent(word, null)
      case "GET": {
        const content = await contentOf(storage, word)
        const now = new Date()
        await db
          .update(wordLinks)
          .set({ readAt: now, usedAt: now })
          .where(linkIs(link))
        return sendContent(word, content)
      }
      case "PROPFIND": {
        const { pathname } = new URL(request.url)
        const inFolder = nameInAddress(word.name)
        return name
          ? describeFile(pathname, word, lockOf(link))
          : describeFolder(pathname, inFolder, word, lockOf(link))
      }
      case "LOCK":
        return await lock(db, link, request)
      case "UNLOCK":
        return await unlock(db, link, request)
      case "PUT":
        return await save(context, word, request)
      default:
        // Word then saves in the plain way.
        return answer(501)
    }
  } catch (error) {
    if (!(error instanceof Refusal)) throw error
    return answer(error.code === "storage_full" ? 507 : 403)
  }
}

type SaveContext = WordContext & { memoId: string; link: Link }

/** Refuses once the version was published, or someone else prepares it. */
function checkDraft({ actor, link }: SaveContext, found: FoundMemo) {
  if (requireDraft(found).id !== link.versionId) {
    throw new Refusal("not_allowed")
  }
  if (found.memo.isTemplate) requireAdmin(actor)
}

const contentOf = async ({ store, secret }: Files, file: WordFile) =>
  decryptFile(
    await decrypt(secret, placeOfFile(file.id), file.keyEncrypted),
    await store.read(file.id)
  )

const lockOf = ({ lockToken, lockedUntil }: Link): DavLock | null =>
  lockToken && lockedUntil && lockedUntil > new Date()
    ? { token: lockToken, until: lockedUntil }
    : null

const linkIs = ({ keyHash }: Link) => eq(wordLinks.keyHash, keyHash)

/** Only one person has the address, so a lock never keeps anybody out. */
async function lock(
  db: Database,
  link: Link,
  request: Request
): Promise<Response> {
  const isRefresh = (await request.text()).trim() === ""
  // A computer that slept can go on with a lock that ended meanwhile.
  if (isRefresh && tokenIn(request.headers.get("If")) !== link.lockToken) {
    return answer(412)
  }
  const [, wanted] =
    /Second-(\d+)/i.exec(request.headers.get("Timeout") ?? "") ?? []
  const seconds = Math.min(
    Math.max(Number(wanted ?? usualLock), shortestLock),
    longestLock
  )
  const token =
    (isRefresh ? link.lockToken : lockOf(link)?.token) ??
    `opaquelocktoken:${crypto.randomUUID()}`
  const until = new Date(Date.now() + seconds * 1000)
  await db
    .update(wordLinks)
    .set({ lockToken: token, lockedUntil: until, usedAt: new Date() })
    .where(linkIs(link))
  return describeLock({ token, until })
}

async function unlock(
  db: Database,
  link: Link,
  request: Request
): Promise<Response> {
  const token = tokenIn(request.headers.get("Lock-Token"))
  if (!token) return answer(400)
  if (token !== link.lockToken) return answer(409)
  await db
    .update(wordLinks)
    .set({ lockToken: null, lockedUntil: null, closedAt: new Date() })
    .where(linkIs(link))
  return answer(204)
}

async function save(
  context: SaveContext,
  before: WordFile,
  request: Request
): Promise<Response> {
  const { db, files: storage, actor, link, memoId } = context
  const asserted = tokenIn(request.headers.get("If"))
  if (asserted && link.lockToken && asserted !== link.lockToken) {
    return answer(412)
  }
  if (Number(request.headers.get("Content-Length")) > largestInWord) {
    return answer(413)
  }
  const content = await request.arrayBuffer()
  if (content.byteLength > largestInWord) return answer(413)
  // Every .docx is a ZIP. With a password it isn't, and nobody could read it.
  const [p, k] = new Uint8Array(content.slice(0, 2))
  if (p !== 0x50 || k !== 0x4b) return answer(415)

  const fingerprint = await fingerprintOf(content)
  const now = new Date()
  const saved = { savedAt: now, usedAt: now }
  if (fingerprint === before.fingerprint) {
    await db.update(wordLinks).set(saved).where(linkIs(link))
    return answerSaved(before)
  }

  // If anything fails after this, the nightly cleaning removes the row.
  const { name, type } = before
  const { id, key } = await db.transaction((tx) =>
    newFileRow(tx, storage.secret, actor, {
      name,
      type,
      size: content.byteLength,
      fingerprint,
    })
  )
  await storage.store.write(id, await encryptFile(key, content))

  const dropped = await change(context, memoId, async (tx, found) => {
    checkDraft(context, found)
    const [current] = await tx.select().from(wordLinks).where(linkIs(link))
    // The page said meanwhile that Word may not save anymore.
    if (!current) throw new Refusal("not_allowed")
    const { versionId } = link
    await tx.update(files).set({ storedAt: now }).where(eq(files.id, id))
    await tx.insert(memoFiles).values({ versionId, fileId: id, kind: "word" })
    const replaced = await dropReplaced(tx, versionId, "word", id)
    await tx
      .update(wordLinks)
      .set({ ...saved, fileId: id })
      .where(linkIs(link))
    await tx.update(memos).set({ changedAt: now }).where(eq(memos.id, memoId))
    // The file from before Word is kept for a while, like any other. People
    // save often, so of what Word saved only the last one stays.
    return replaced.includes(current.fileId ?? "") ? replaced : []
  })
  for (const old of dropped) await removeNow(db, storage, old)
  return answerSaved({ id, storedAt: now })
}

/** Instead of a month later. Does nothing if something else has the file. */
async function removeNow(db: Database, { store }: Files, id: string) {
  const isOld = and(eq(files.id, id), isNotNull(files.removedAt))
  try {
    if ((await db.$count(files, isOld)) === 0) return
    await store.remove(id)
    await db.delete(files).where(isOld)
  } catch (error) {
    // It was saved. The nightly cleaning tries this again.
    console.error("An old file could not be removed", {
      name: (error as Error).name,
    })
  }
}
