import { and, eq, isNotNull, isNull, sql } from "drizzle-orm"
import { z } from "zod"

import { files } from "../db/schema"
import {
  encryptedSize,
  largestFile,
  typeNames,
  typeOfName,
  type NewFile,
  type OpenedFile,
  type Upload,
} from "../shared/files"
import { freeLimits, stopUploadsAt } from "../shared/limits"
import type { Actor } from "./actor"
import type { Database } from "./database"
import { decrypt, encrypt } from "./encryption"
import type { FileStore } from "./file-store"
import { Refusal } from "./refusal"

// What every feature with files shares. The feature decides who may do what,
// and has a table of its own that says what a file belongs to. The browser gets
// a file's key and a private address, and does the rest: see src/lib/files.ts.

export type Files = { store: FileStore; secret: string | undefined }

/** Zod stays out of the browser, where the rules for its pages stop it. */
export const newFile = z
  .strictObject({
    name: z.string().trim().min(1).max(200),
    type: z.enum(typeNames),
    size: z.number().int().positive().max(largestFile),
    fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .refine(({ name, type }) => typeOfName(name) === type, {
    path: ["name"],
  }) satisfies z.ZodType<NewFile>

const keyLength = 32

/** Ties the key to its file, so it can't be moved to another one. */
/** What its encryption belongs to, so nobody can exchange two of them. */
export const placeOfFile = (id: string) => `files/${id}`

/** Neither removed nor still being sent. */
export const isThere = and(isNotNull(files.storedAt), isNull(files.removedAt))

/** In bytes, with those that are removed but still kept. */
export async function spaceUsed(db: Database): Promise<number> {
  const [{ used }] = await db
    .select({
      used: sql<string>`coalesce(sum(${files.size}::bigint + ${encryptedSize(0)}), 0)`,
    })
    .from(files)
  return Number(used)
}

/** The files of one place, such as a record, that nobody removed. */
export type PlaceFile = Pick<
  typeof files.$inferSelect,
  "id" | "addedBy" | "fingerprint" | "size" | "storedAt"
>
export const placeFile = {
  id: files.id,
  addedBy: files.addedBy,
  fingerprint: files.fingerprint,
  size: files.size,
  storedAt: files.storedAt,
}

/**
 * Writes a file down before the browser sends it. The caller locks its place,
 * and connects the file to it if it is new.
 */
export async function addFile(
  tx: Database,
  context: Files,
  actor: Actor,
  { others, most }: { others: PlaceFile[]; most: number },
  file: NewFile
): Promise<{ upload: Upload; isNew: boolean }> {
  const same = others.filter((one) => one.fingerprint === file.fingerprint)
  if (same.some(({ storedAt }) => storedAt)) throw new Refusal("already_added")

  const failed = same.find(
    ({ addedBy, size }) => addedBy === actor.userId && size === file.size
  )
  if (failed) {
    const upload = await restartFile(tx, context, failed.id, file)
    return { upload, isNew: false }
  }
  // Those that were never sent count too, or they could fill the space.
  if (others.length >= most) throw new Refusal("too_many_files")
  return { upload: await startFile(tx, context, actor, file), isNew: true }
}

/** Writes down a new file with a key of its own, and gives its ID and key. */
export async function newFileRow(
  tx: Database,
  secret: string | undefined,
  actor: Actor,
  file: NewFile
): Promise<{ id: string; key: string }> {
  const size = encryptedSize(file.size)
  if (
    (await spaceUsed(tx)) + size >
    freeLimits.neon_files.most * stopUploadsAt
  ) {
    throw new Refusal("storage_full")
  }

  const id = crypto.randomUUID()
  const key = btoa(
    String.fromCharCode(...crypto.getRandomValues(new Uint8Array(keyLength)))
  )
  await tx.insert(files).values({
    ...file,
    id,
    keyEncrypted: await encrypt(secret, placeOfFile(id), key),
    addedBy: actor.userId,
  })
  return { id, key }
}

async function startFile(
  tx: Database,
  { store, secret }: Files,
  actor: Actor,
  file: NewFile
): Promise<Upload> {
  const { id, key } = await newFileRow(tx, secret, actor, file)
  const address = await store.uploadAddress(id, encryptedSize(file.size))
  return { id, key, address }
}

/** The same file once more, after sending it failed. */
async function restartFile(
  tx: Database,
  { store, secret }: Files,
  id: string,
  { name, type }: NewFile
): Promise<Upload> {
  const [{ size, keyEncrypted }] = await tx
    .update(files)
    .set({ name, type, createdAt: new Date() })
    .where(eq(files.id, id))
    .returning()
  return {
    id,
    key: await decrypt(secret, placeOfFile(id), keyEncrypted),
    address: await store.uploadAddress(id, encryptedSize(size)),
  }
}

/** Only for whoever started it. From here on, others see the file. */
export async function finishFile(
  tx: Database,
  { store }: Files,
  actor: Actor,
  id: string,
  others: PlaceFile[]
): Promise<void> {
  const [file] = await tx
    .select({ size: files.size, fingerprint: files.fingerprint })
    .from(files)
    .where(
      and(
        eq(files.id, id),
        eq(files.addedBy, actor.userId),
        isNull(files.storedAt)
      )
    )
    .for("update")
  if (!file) throw new Refusal("not_found")
  if ((await store.sizeOf(id)) !== encryptedSize(file.size)) {
    throw new Refusal("invalid", ["file"])
  }
  // Two people can send the same file at once.
  if (
    others.some(
      ({ storedAt, fingerprint }) =>
        storedAt && fingerprint === file.fingerprint
    )
  ) {
    throw new Refusal("already_added")
  }
  await tx.update(files).set({ storedAt: new Date() }).where(eq(files.id, id))
}

export async function openFile(
  db: Database,
  { store, secret }: Files,
  id: string
): Promise<OpenedFile> {
  const [file] = await db.select().from(files).where(eq(files.id, id))
  if (!file?.storedAt || file.removedAt) throw new Refusal("not_found")
  return {
    name: file.name,
    type: file.type,
    fingerprint: file.fingerprint,
    key: await decrypt(secret, placeOfFile(id), file.keyEncrypted),
    address: await store.openAddress(id),
  }
}

/** Nobody sees it anymore. The file itself goes some days later. */
export async function removeFile(tx: Database, id: string): Promise<void> {
  await tx.update(files).set({ removedAt: new Date() }).where(eq(files.id, id))
}
