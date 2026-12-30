import { and, eq, inArray } from "drizzle-orm"
import { z } from "zod"

import { memoFiles, memoVersions } from "../db/schema"
import { mostAttached, type Upload } from "../shared/files"
import { longestPlace } from "../shared/memos"
import {
  change,
  dropFile,
  dropNewPaper,
  end,
  filesOf,
  write,
} from "./memo-changes"
import { tellMemoComplete, tellMemoCopied } from "./memo-emails"
import { canAddPaper, type Context, type FoundMemo } from "./memos"
import { addFile, finishFile, newFile, type Files } from "./files"
import { parseInput } from "./input"
import { Refusal } from "./refusal"

// What people signed on paper. Its initiator sends the scan or the photos one
// by one, and nobody sees them before they say that it is complete. A later
// change works the same way, so the last scan stays until the new one is there.

type WithFiles = Context & { files: Files }

const fileTypes = ["application/pdf", "image/jpeg", "image/png", "image/webp"]

/** Long enough for a slow connection. What is older was given up. */
const longestSending = 60 * 60 * 1000
const mostStarted = 3 * mostAttached

function requirePaper(found: FoundMemo) {
  if (!canAddPaper(found)) throw new Refusal("not_allowed")
  return found.latest!
}

export const startPaperFile = (
  context: WithFiles,
  id: string,
  input: unknown
): Promise<Upload> =>
  change(context, id, async (tx, found) => {
    const { id: versionId } = requirePaper(found)
    const file = parseInput(newFile, input)
    if (!fileTypes.includes(file.type)) throw new Refusal("invalid", ["file"])
    await dropNewPaper(tx, versionId, {
      startedBefore: new Date(Date.now() - longestSending),
    })
    const started = (await filesOf(tx, versionId)).filter(
      ({ kind }) => kind === "new_paper"
    )
    if (started.length >= mostStarted) throw new Refusal("too_many_files")
    // Someone can start over with the same files, such as after a reload.
    const others = started.filter(({ storedAt }) => storedAt === null)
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
        .values({ versionId, fileId: upload.id, kind: "new_paper" })
    }
    return upload
  })

export const finishPaperFile = (
  context: WithFiles,
  id: string,
  fileId: string
): Promise<void> =>
  change(context, id, async (tx, found) => {
    const all = await filesOf(tx, requirePaper(found).id)
    if (!all.some((one) => one.id === fileId && one.kind === "new_paper")) {
      throw new Refusal("not_found")
    }
    await finishFile(tx, context.files, context.actor, fileId, [])
  })

const paperInput = z.strictObject({
  files: z.array(z.uuid()).min(1).max(mostAttached),
  place: z
    .string()
    .trim()
    .max(longestPlace)
    .transform((text) => text || null)
    .nullable(),
})

/** These files are all of it. The first time, the memo is approved then. */
export const savePaper = (
  context: Context,
  id: string,
  input: unknown
): Promise<void> =>
  change(context, id, async (tx, found) => {
    const { id: versionId } = requirePaper(found)
    const { files: wanted, place } = parseInput(paperInput, input)
    const there = (await filesOf(tx, versionId)).filter(
      ({ kind }) => kind === "paper" || kind === "new_paper"
    )
    const isStored = (fileId: string) =>
      there.some((one) => one.id === fileId && one.storedAt !== null)
    if (!wanted.every(isStored)) throw new Refusal("invalid", ["files"])

    for (const one of there) {
      if (!wanted.includes(one.id)) await dropFile(tx, versionId, one.id)
    }
    await tx
      .update(memoFiles)
      .set({ kind: "paper" })
      .where(
        and(
          eq(memoFiles.versionId, versionId),
          inArray(memoFiles.fileId, wanted)
        )
      )
    await tx
      .update(memoVersions)
      .set({
        paperAddedBy: context.actor.userId,
        paperAddedAt: new Date(),
        paperPlace: place,
      })
      .where(eq(memoVersions.id, versionId))

    const isFirst = found.memo.status === "paper"
    await write(tx, context, {
      memoId: id,
      versionId,
      kind: isFirst ? "paper_added" : "paper_changed",
    })
    if (!isFirst) return
    await end(tx, id, versionId, "approved")
    await tellMemoComplete(
      tx,
      context.today,
      found.memo,
      versionId,
      context.actor
    )
    await tellMemoCopied(tx, context.today, found.memo)
  })
