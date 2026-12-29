import { mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { PDFDocument } from "@cantoo/pdf-lib"
import type { ClientBase } from "pg"
import sharp from "sharp"

import { hashOf, type OldPlace } from "./old-memo-app"

// A made-up copy of the old memo app, with every kind of memo that it can
// have. Its five people are given by their addresses.

const sample = (name: string) =>
  readFile(join(import.meta.dirname, "samples", name))

/** What the old app itself made of "made-up old password". */
export const samplePassword = "made-up old password"
export const samplePasswordHash =
  "3aecb86e93667ad218e219d9fee71446:13cd661fdbe544afa5ced6e7a874a5dd2f74b5153e8ec3ce28a24cf2a900f66bef3388a81551fc8c444db5f5901e93a1017030a9c2fafa77d14bbeded04739ac"

const day = (date: number, hour = 4) =>
  `2026-11-${String(date).padStart(2, "0")}T${String(hour).padStart(2, "0")}:00:00Z`
/** On the made-up memos, which are A4. */
const placeAt = (column: number): OldPlace => ({
  page: 0,
  x: 60 + column * 170,
  y: 115,
  width: 140,
  height: 70,
})

export async function makeOldApp(
  client: ClientBase,
  folder: string,
  [writer, first, second, third, stranger]: string[]
) {
  const save = async (key: string, content: Uint8Array) => {
    const path = join(folder, key)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, content)
    return hashOf(content)
  }
  const add = async (table: string, row: Record<string, unknown>) => {
    const names = Object.keys(row).map((name) => `"${name}"`)
    await client.query(
      `insert into "${table}" (${names.join()}) values (${names.map((_, index) => `$${index + 1}`).join()})`,
      Object.values(row).map((value) =>
        Array.isArray(value) ? JSON.stringify(value) : value
      )
    )
  }
  await client.query((await sample("old-memo-app.sql")).toString())

  const emails = { writer, first, second, third, stranger }
  for (const [id, email] of Object.entries(emails)) {
    // The old app kept them as people typed them.
    const typed = id === "first" ? email.toUpperCase() : email
    await add("user", { id, name: id, email: typed, email_verified: true })
    if (id === "third") continue
    await add("account", {
      id,
      account_id: id,
      provider_id: "credential",
      user_id: id,
      password: samplePasswordHash,
    })
  }

  const pictures = {
    writer: await sample("signature-1.png"),
    // A photo on paper.
    first: await sharp(await sample("signature-2.png"))
      .flatten({ background: "#e8e4da" })
      .jpeg()
      .toBuffer(),
    second: await sample("signature-3.png"),
  }
  for (const [id, picture] of Object.entries(pictures)) {
    await save(`signatures/${id}`, picture)
    await add("user_signatures", {
      id,
      user_id: id,
      file: `signatures/${id}`,
      mime_type: id === "first" ? "image/jpeg" : "image/png",
      created_at: day(1),
    })
  }
  const sign = async (who: keyof typeof pictures, id: string, at: string) => ({
    signature_file: `memoSignatures/${id}`,
    signature_hash: await save(`memoSignatures/${id}`, pictures[who]),
    signed_at: at,
    updated_at: at,
    status: "approved",
  })
  const signOwn = async (id: string) => {
    const file = `memoSignatures/creator-${id}`
    return {
      creator_signature_slots: [placeAt(0)],
      creator_signature_file: file,
      creator_signature_hash: await save(file, pictures.writer),
    }
  }

  const org = { organization_id: "company" }
  const word = await readFile(
    join(import.meta.dirname, "../e2e/made-up-memo.docx")
  )
  const memo = (id: string, name: string, status: string, date: number) =>
    add("memos", {
      ...org,
      id,
      name,
      status,
      created_by: "writer",
      created_at: day(date),
    })
  const version = async (
    id: string,
    memoId: string,
    status: string,
    created: string,
    row: Record<string, unknown> = {}
  ) => {
    await save(`memoVersions/${id}.docx`, word)
    await add("memo_versions", {
      ...org,
      id,
      memo_id: memoId,
      status,
      file: `memoVersions/${id}.docx`,
      created_at: created,
      ...row,
    })
  }
  const step = (
    id: string,
    versionId: string,
    userId: string,
    position: number,
    row: Record<string, unknown> = {}
  ) =>
    add("memo_version_users", {
      ...org,
      id,
      memo_version_id: versionId,
      user_id: userId,
      step: position,
      created_at: day(1),
      ...row,
    })
  const attach = async (
    id: string,
    memoId: string,
    versionIds: string[],
    name: string,
    content: Uint8Array
  ) => {
    const file = `attachments/${id}.${name.split(".").at(-1)}`
    await save(file, content)
    await add("memo_attachments", {
      ...org,
      id,
      memo_id: memoId,
      name,
      file,
      mime_type: name.includes(".")
        ? "application/octet-stream"
        : "application/pdf",
      size: content.length,
    })
    for (const versionId of versionIds) {
      await add("memo_version_attachments", {
        ...org,
        id: `${id}-${versionId}`,
        memo_version_id: versionId,
        memo_attachment_id: id,
        order: 0,
      })
    }
  }
  const review = async (id: string, name: string) => ({
    review_hash: await save(`memoReviews/${id}.pdf`, await sample(name)),
  })

  // Approved. The last approval put the signatures into the PDF itself.
  await memo("approved", "Old memo: fire safety training", "approved", 2)
  const base = await review("approved-1", "memo-training.pdf")
  const signed = await PDFDocument.load(await sample("memo-training.pdf"))
  const page = signed.getPage(0)
  for (const [index, name] of [1, 2, 3].entries()) {
    const picture = await signed.embedPng(await sample(`signature-${name}.png`))
    const { x, y, width } = placeAt(index)
    page.drawImage(picture, { x, y: y + 9, ...picture.scaleToFit(width, 60) })
  }
  signed.addPage([595, 842]).drawText("Approval record", { x: 60, y: 760 })
  await version("approved-1", "approved", "approved", day(2), {
    ...base,
    ...(await signOwn("approved-1")),
    final_hash: await save("memoReviews/approved-1.pdf", await signed.save()),
    published_at: day(2, 5),
    approved_at: day(4),
  })
  await step("a1", "approved-1", "first", 1, {
    // Someone could sign in several places.
    signature_slots: [placeAt(1), placeAt(2)],
    ...(await sign("first", "a1", day(3))),
    comment: "Please also ask the second floor",
  })
  await step("a2", "approved-1", "second", 2, {
    signature_slots: [placeAt(2)],
    ...(await sign("second", "a2", day(4))),
  })
  await attach(
    "plan",
    "approved",
    ["approved-1"],
    "Plan.pdf",
    await sample("memo-chairs.pdf")
  )
  await attach(
    "slides",
    "approved",
    ["approved-1"],
    "Slides.pptx",
    Buffer.from("made up")
  )

  // Approved by someone who had no place to sign.
  await memo("unsigned", "Old memo: office hours in Ramadan", "approved", 5)
  const plain = await sample("memo-chairs.pdf")
  await version("unsigned-1", "unsigned", "approved", day(5), {
    review_hash: hashOf(plain),
    final_hash: await save("memoReviews/unsigned-1.pdf", plain),
    published_at: day(5, 5),
    approved_at: day(6),
  })
  await step("u1", "unsigned-1", "third", 1, {
    status: "approved",
    updated_at: day(6),
  })

  // Still going on: the first has signed, the second is next.
  await memo("waiting", "Old memo: twelve chairs", "published", 10)
  await version("waiting-1", "waiting", "published", day(10), {
    ...(await review("waiting-1", "memo-chairs.pdf")),
    ...(await signOwn("waiting-1")),
    published_at: day(10, 5),
  })
  await step("w1", "waiting-1", "first", 1, {
    signature_slots: [placeAt(1)],
    ...(await sign("first", "w1", day(11))),
  })
  await step("w2", "waiting-1", "second", 2, { signature_slots: [placeAt(2)] })

  // Came back, and its writer already works on the next version.
  await memo("returned", "Old memo: two printers", "draft", 12)
  await version("returned-1", "returned", "returned", day(12), {
    ...(await review("returned-1", "memo-printers.pdf")),
    ...(await signOwn("returned-1")),
    published_at: day(12, 5),
    returned_at: day(13),
    returned_by: "second",
    comment: "How long is the guarantee?",
  })
  await step("r1", "returned-1", "second", 1, {
    status: "returned",
    comment: "How long is the guarantee?",
    signature_slots: [placeAt(1)],
    updated_at: day(13),
  })
  await version("returned-2", "returned", "draft", day(14))
  await step("r2", "returned-2", "second", 1)

  // Taken back by its writer, who did nothing since.
  await memo("recalled", "Old memo: new door locks", "returned", 15)
  await version("recalled-1", "recalled", "returned", day(15), {
    ...(await review("recalled-1", "memo-printers.pdf")),
    published_at: day(15, 5),
    returned_at: day(16),
    returned_by: "writer",
    comment: "Wrong price",
  })
  await step("c1", "recalled-1", "first", 1)

  // Never sent, put away after it was sent, and put away before that.
  await memo("draft", "Old memo: parking", "draft", 17)
  await version("draft-1", "draft", "draft", day(17))
  await step("d1", "draft-1", "first", 1)
  // The old app let people approve what they wrote themselves.
  await step("d2", "draft-1", "writer", 2)
  await attach(
    "offer",
    "draft",
    ["draft-1"],
    "Offer",
    await sample("memo-chairs.pdf")
  )
  await memo("archived", "Old memo: summer party", "archived", 18)
  await version("archived-1", "archived", "archived", day(18), {
    ...(await review("archived-1", "memo-chairs.pdf")),
    published_at: day(18, 5),
    archived_at: day(19),
    archive_comment: "Not this year",
  })
  await step("x1", "archived-1", "second", 1)
  await memo("never", "Old memo: nothing", "archived", 20)
  await version("never-1", "never", "archived", day(20), {
    archived_at: day(20, 6),
  })
  // Nobody needs a record for this one.
  await step("n1", "never-1", "stranger", 1)
}
