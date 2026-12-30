import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import type { ClientBase } from "pg"

// Reads the database and the files of the old memo app (nazihar/memo). It
// changes nothing there. Rows that someone deleted are left out, as that app
// itself does.

/** A place for a signature, in points from the lower left corner. */
export type OldPlace = {
  /** Counted from 0. */
  page: number
  x: number
  y: number
  width: number
  height: number
}

export type OldPerson = {
  id: string
  name: string
  email: string
  /** Empty if they only signed in with Microsoft or Google. */
  passwordHash: string | null
  signature: { file: string; at: Date } | null
}

export type OldStep = {
  userId: string
  status: "pending" | "approved" | "returned"
  comment: string | null
  places: OldPlace[] | null
  signatureFile: string | null
  signatureHash: string | null
  signedAt: Date | null
  changedAt: Date
}

export type OldAttachment = {
  id: string
  name: string
  file: string
  mimeType: string
}

export type OldVersion = {
  id: string
  file: string
  /** Nobody ever wrote in its empty page. Null if the old app doesn't say. */
  wasNeverSaved: boolean | null
  comment: string | null
  publishedAt: Date | null
  approvedAt: Date | null
  returnedAt: Date | null
  archivedAt: Date | null
  archiveComment: string | null
  places: OldPlace[] | null
  signatureFile: string | null
  signatureHash: string | null
  reviewHash: string | null
  finalHash: string | null
  steps: OldStep[]
  attachments: OldAttachment[]
}

export type OldMemo = {
  id: string
  name: string
  status: "draft" | "published" | "approved" | "returned" | "archived"
  createdBy: string
  createdAt: Date
  /** The oldest first. */
  versions: OldVersion[]
}

export type OldApp = {
  people: OldPerson[]
  /** The oldest first. */
  memos: OldMemo[]
  /** Null if there is no such file. */
  read: (key: string) => Promise<Uint8Array<ArrayBuffer> | null>
}

export async function readOldApp(
  client: ClientBase,
  /** Holds the files by their keys, such as signatures/abc. */
  folder: string
): Promise<OldApp> {
  const rows = async <Row extends object>(question: string) =>
    (await client.query<Row>(question)).rows

  const people = await rows<
    Omit<OldPerson, "signature"> & { file: string | null; at: Date }
  >(`
    select u.id, u.name, u.email,
      case when u.email_verified and not coalesce(u.banned, false)
        then a.password end as "passwordHash",
      s.file, coalesce(s.updated_at, s.created_at) as at
    from "user" u
    left join account a on a.user_id = u.id and a.provider_id = 'credential'
    left join user_signatures s on s.user_id = u.id and s.deleted_at is null
    where u.deleted_at is null
    order by u.created_at, u.id`)
  const memos = await rows<Omit<OldMemo, "versions">>(`
    select id, name, status, created_by as "createdBy",
      created_at as "createdAt"
    from memos where deleted_at is null order by created_at, id`)
  const versions = await rows<
    Omit<OldVersion, "steps" | "attachments"> & { memoId: string }
  >(`
    select id, memo_id as "memoId", file, comment,
      source_etag like 'seed|%' as "wasNeverSaved",
      published_at as "publishedAt", approved_at as "approvedAt",
      returned_at as "returnedAt", archived_at as "archivedAt",
      archive_comment as "archiveComment", creator_signature_slots as places,
      creator_signature_file as "signatureFile",
      creator_signature_hash as "signatureHash",
      review_hash as "reviewHash", final_hash as "finalHash"
    from memo_versions where deleted_at is null order by created_at, id`)
  const steps = await rows<OldStep & { versionId: string }>(`
    select memo_version_id as "versionId", user_id as "userId", status, comment,
      signature_slots as places, signature_file as "signatureFile",
      signature_hash as "signatureHash", signed_at as "signedAt",
      coalesce(signed_at, updated_at, created_at) as "changedAt"
    from memo_version_users where deleted_at is null order by step, id`)
  const attachments = await rows<OldAttachment & { versionId: string }>(`
    select l.memo_version_id as "versionId", a.id, a.name, a.file,
      a.mime_type as "mimeType"
    from memo_version_attachments l
    join memo_attachments a on a.id = l.memo_attachment_id
    where l.deleted_at is null and a.deleted_at is null
    order by l."order", l.id`)

  return {
    people: people.map(({ file, at, ...person }) => ({
      ...person,
      signature: file === null ? null : { file, at },
    })),
    memos: memos.map((memo) => ({
      ...memo,
      versions: versions
        .filter(({ memoId }) => memoId === memo.id)
        .map((version) => ({
          ...version,
          steps: steps.filter(({ versionId }) => versionId === version.id),
          attachments: attachments.filter(
            ({ versionId }) => versionId === version.id
          ),
        })),
    })),
    read: async (key) => {
      if (!/^[\w-]+\/[\w.-]+$/.test(key)) throw new Error("Not a file's key")
      try {
        return Uint8Array.from(await readFile(join(folder, key)))
      } catch (error) {
        if ((error as { code?: string }).code === "ENOENT") return null
        throw error
      }
    },
  }
}

export const hashOf = (content: Uint8Array | string) =>
  createHash("sha256").update(content).digest("hex")

/** Always the same new ID for the same old one, so nothing moves twice. */
export function newIdOf(kind: string, oldId: string): string {
  const hash = hashOf(`old-memo-app/${kind}/${oldId}`)
  return [
    hash.slice(0, 8),
    hash.slice(8, 12),
    `4${hash.slice(13, 16)}`,
    `8${hash.slice(17, 20)}`,
    hash.slice(20, 32),
  ].join("-")
}
