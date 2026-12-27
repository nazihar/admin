import { and, eq, isNull } from "drizzle-orm"

import { activityLog, signatures } from "../db/schema"
import { largestSignature, type OwnSignature } from "../shared/memos"
import type { Actor } from "./actor"
import type { Database } from "./database"
import { decrypt, encrypt } from "./encryption"
import { Refusal } from "./refusal"

// Signatures are encrypted, because a picture of one could be put under
// anything. Only the person can add, change or remove theirs. A memo keeps the
// one it was signed with.

export type WithSecret = {
  db: Database
  actor: Actor
  secret: string | undefined
}

/** What its encryption belongs to, so nobody can exchange two of them. */
export const placeOfSignature = (id: string) => `signatures/${id}`

function requireEmployee({ employeeId }: Actor): string {
  if (!employeeId) throw new Refusal("not_allowed")
  return employeeId
}

const isPng = (image: Uint8Array) =>
  [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every(
    (byte, index) => image[index] === byte
  )

const toBase64 = (bytes: Uint8Array) => {
  let text = ""
  for (const byte of bytes) text += String.fromCharCode(byte)
  return btoa(text)
}

/** The one that is used now. */
export async function currentSignature(db: Database, employeeId: string) {
  const [signature] = await db
    .select()
    .from(signatures)
    .where(
      and(eq(signatures.employeeId, employeeId), isNull(signatures.replacedAt))
    )
  return signature
}

export async function getOwnSignature({
  db,
  actor,
  secret,
}: WithSecret): Promise<OwnSignature | null> {
  const signature = await currentSignature(db, requireEmployee(actor))
  if (!signature) return null
  return {
    image: await decrypt(
      secret,
      placeOfSignature(signature.id),
      signature.imageEncrypted
    ),
    savedAt: signature.createdAt.toISOString(),
  }
}

/** The picture, for a page of a memo that this person was found to see. */
export async function readSignature(
  db: Database,
  secret: string | undefined,
  id: string
): Promise<string> {
  const [signature] = await db
    .select()
    .from(signatures)
    .where(eq(signatures.id, id))
  if (!signature) throw new Refusal("not_found")
  return decrypt(secret, placeOfSignature(id), signature.imageEncrypted)
}

/** Takes the place of the one from before, for memos signed from now on. */
export async function saveSignature(
  { db, actor, secret }: WithSecret,
  image: Uint8Array | null
): Promise<void> {
  const employeeId = requireEmployee(actor)
  if (image && (image.length > largestSignature || !isPng(image))) {
    throw new Refusal("invalid", ["signature"])
  }
  await db.transaction(async (tx) => {
    const replaced = await tx
      .update(signatures)
      .set({ replacedAt: new Date() })
      .where(
        and(
          eq(signatures.employeeId, employeeId),
          isNull(signatures.replacedAt)
        )
      )
      .returning({ id: signatures.id })
    if (image) {
      const id = crypto.randomUUID()
      await tx.insert(signatures).values({
        id,
        employeeId,
        imageEncrypted: await encrypt(
          secret,
          placeOfSignature(id),
          `data:image/png;base64,${toBase64(image)}`
        ),
      })
    } else if (replaced.length === 0) {
      return
    }
    await tx.insert(activityLog).values({
      actorId: actor.userId,
      action: image ? "signature.saved" : "signature.removed",
      employeeId,
    })
  })
}
