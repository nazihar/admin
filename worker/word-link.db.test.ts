import { eq, sql } from "drizzle-orm"
import { afterAll, beforeAll, expect, it } from "vitest"

import { files, users, wordLinks } from "../db/schema"
import type { MemoDetails, WordState } from "../shared/memos"
import { largestInWord } from "../shared/files"
import {
  add,
  admin,
  ask,
  close,
  db,
  draftFor,
  first,
  newContent,
  password,
  prepareMemoTests,
  second,
  send,
  stored,
  writer,
} from "./memo-test-app"
import { nameInAddress } from "./word-link"

afterAll(close)
beforeAll(prepareMemoTests)

async function prepare() {
  const draft = draftFor([first])
  const { body } = await send(writer, "POST", "/memos", draft)
  const word = await add(writer, body.id, "word")
  const pdf = await add(writer, body.id, "pdf")
  return { id: body.id, word, pdf }
}
const open = async (id: string, person = writer) => {
  const { status, body } = await send<{ path: string }>(
    person,
    "POST",
    `/memos/${id}/in-word`
  )
  expect(status).toBe(201)
  return body.path
}
const stateOf = async (id: string) =>
  (await send<WordState>(writer, "GET", `/memos/${id}/in-word`)).body
const versionOf = async (id: string) =>
  (await send<MemoDetails>(writer, "GET", `/memos/${id}`)).body.versions[0]

const lockBody = `<?xml version="1.0"?><D:lockinfo xmlns:D="DAV:"><D:lockscope><D:exclusive/></D:lockscope><D:locktype><D:write/></D:locktype></D:lockinfo>`
async function lock(path: string) {
  const response = await ask(path, {
    method: "LOCK",
    headers: { Timeout: "Second-300" },
    body: lockBody,
  })
  expect(response.status).toBe(200)
  const token = response.headers.get("Lock-Token")!
  expect(await response.text()).toContain(token.slice(1, -1))
  return token
}
const put = async (path: string, body: ArrayBuffer, token?: string) =>
  (
    await ask(path, {
      method: "PUT",
      headers: token ? { If: `(${token})` } : {},
      body,
    })
  ).status
const read = async (path: string) =>
  new Uint8Array(await (await ask(path, { method: "GET" })).arrayBuffer())

it("opens, locks, saves and closes a draft as Word does", async () => {
  const { id, word, pdf } = await prepare()
  const path = await open(id)
  expect(path).toMatch(/^\/api\/word\/[0-9a-f]{32}\/Memo\.docx$/)
  // The same address again, or Word would open the file twice.
  expect(await open(id)).toBe(path)
  expect(await stateOf(id)).toEqual({
    readAt: null,
    closedAt: null,
    isOpen: false,
    savedAt: null,
    saved: null,
  })

  const options = await ask(path, { method: "OPTIONS" })
  expect(options.status).toBe(200)
  expect(options.headers.get("DAV")).toBe("1,2")
  const head = await ask(path, { method: "HEAD" })
  expect(head.status).toBe(200)
  expect(head.headers.get("ETag")).toBe(`"${word}"`)
  const found = await ask(path, { method: "PROPFIND", headers: { Depth: "0" } })
  expect(found.status).toBe(207)
  expect(await found.text()).toContain(`<D:href>${path}</D:href>`)
  const folder = await ask(path.replace("Memo.docx", ""), {
    method: "PROPFIND",
  })
  expect(await folder.text()).toContain("<D:collection/>")

  const token = await lock(path)
  expect((await stateOf(id)).isOpen).toBe(true)
  const refreshed = await ask(path, {
    method: "LOCK",
    headers: { If: `(${token})` },
  })
  expect(refreshed.status).toBe(200)

  const content = newContent()
  expect(await put(path, content, token)).toBe(204)
  expect(await read(path)).toEqual(new Uint8Array(content))
  const { savedAt, saved } = await stateOf(id)
  expect(savedAt).not.toBeNull()
  const version = await versionOf(id)
  expect(version.word).toMatchObject({ id: saved!.id, name: "Memo.docx" })
  expect(saved!.id).not.toBe(word)
  // The pages of the text before aren't of this one.
  expect(version.pdf).toBeNull()
  expect(stored.has(pdf)).toBe(true)

  const closed = await ask(path, {
    method: "UNLOCK",
    headers: { "Lock-Token": token },
  })
  expect(closed.status).toBe(204)
  expect(await stateOf(id)).toMatchObject({
    isOpen: false,
    closedAt: expect.any(String),
  })
})

it("knows when Word has it, and stays the same until someone edits", async () => {
  const { id } = await prepare()
  const path = await open(id)
  const about = async (method: string) => {
    const { headers } = await ask(path, { method })
    return [headers.get("ETag"), headers.get("Last-Modified")]
  }
  const listed = async () => {
    const found = await ask(path, { method: "PROPFIND" })
    const text = await found.text()
    return ["getetag", "getlastmodified"].map((name) =>
      new RegExp(`<D:${name}>(.*?)<`).exec(text)![1].replaceAll("&quot;", '"')
    )
  }
  const before = await about("HEAD")
  expect((await stateOf(id)).readAt).toBeNull()
  // In Protected View Word only reads it.
  expect(await about("GET")).toEqual(before)
  const { readAt, isOpen } = await stateOf(id)
  expect(readAt).not.toBeNull()
  expect(isOpen).toBe(false)
  const again = await send<{ state: WordState }>(
    writer,
    "POST",
    `/memos/${id}/in-word`
  )
  expect(again.body.state.readAt).toBe(readAt)

  // Or Word would say that someone else changed it.
  await lock(path)
  expect(await about("HEAD")).toEqual(before)
  expect(await about("GET")).toEqual(before)
  expect(await listed()).toEqual(before)

  // After a save, Word knows the file as the server does.
  for (const body of [newContent(), await read(path)]) {
    const { headers } = await ask(path, { method: "PUT", body })
    const after = [headers.get("ETag"), headers.get("Last-Modified")]
    expect(after[0]).not.toBe(before[0])
    expect(after).toEqual(await about("HEAD"))
  }
})

it("keeps the file from before, and only the last one from Word", async () => {
  const { id, word } = await prepare()
  const path = await open(id)
  expect(await put(path, newContent())).toBe(204)
  const one = (await stateOf(id)).saved!.id
  const content = newContent()
  expect(await put(path, content)).toBe(204)
  const two = (await stateOf(id)).saved!.id
  expect(stored.has(word)).toBe(true)
  expect(stored.has(one)).toBe(false)
  expect(await db.$count(files, eq(files.id, one))).toBe(0)
  expect(stored.has(two)).toBe(true)
  // Saved once more without a change.
  expect(await put(path, content)).toBe(204)
  expect((await stateOf(id)).saved!.id).toBe(two)
})

it("refuses the PDF of a Word file that was saved again", async () => {
  const { id, word } = await prepare()
  await put(await open(id), newContent())
  const { saved } = await stateOf(id)
  await add(writer, id, "pdf", { word })
  expect((await versionOf(id)).pdf).toBeNull()
  await add(writer, id, "pdf", { word: saved!.id })
  expect((await versionOf(id)).pdf).not.toBeNull()
})

it("never saves over a file that was added on the page", async () => {
  const { id } = await prepare()
  const path = await open(id)
  const token = await lock(path)
  const word = await add(writer, id, "word")
  expect(await put(path, newContent(), token)).toBe(404)
  expect((await versionOf(id)).word!.id).toBe(word)
  expect((await stateOf(id)).isOpen).toBe(false)
  expect(await open(id)).not.toBe(path)
})

it("refuses other locks, and what isn't a Word file", async () => {
  const { id } = await prepare()
  const path = await open(id)
  await lock(path)
  const other = "<opaquelocktoken:another>"
  expect(await put(path, newContent(), other)).toBe(412)
  const refresh = await ask(path, {
    method: "LOCK",
    headers: { If: `(${other})` },
  })
  expect(refresh.status).toBe(412)
  expect(await put(path, new ArrayBuffer(0))).toBe(415)
  const large = new Uint8Array(largestInWord + 1)
  large.set([0x50, 0x4b])
  expect(await put(path, large.buffer)).toBe(413)
  expect((await ask(path, { method: "DELETE" })).status).toBe(501)
  expect((await stateOf(id)).savedAt).toBeNull()
})

it("ends when the memo is published", async () => {
  const { id } = await prepare()
  const path = await open(id)
  const token = await lock(path)
  const published = await send(writer, "POST", `/memos/${id}/publish`, {
    password,
  })
  expect(published.status).toBe(204)
  expect((await ask(path, { method: "GET" })).status).toBe(403)
  expect(await put(path, newContent(), token)).toBe(403)
  expect((await send(writer, "POST", `/memos/${id}/in-word`)).status).toBe(403)
})

it("ends when the writer closes it, loses the login or a day passes", async () => {
  const { id } = await prepare()
  const path = await open(id)
  const status = async () => (await ask(path, { method: "GET" })).status
  expect(await status()).toBe(200)

  const [{ userId }] = await db
    .select({ userId: wordLinks.userId })
    .from(wordLinks)
    .orderBy(sql`${wordLinks.usedAt} desc`)
    .limit(1)
  const disable = (disabledAt: Date | null) =>
    db.update(users).set({ disabledAt }).where(eq(users.id, userId))
  await disable(new Date())
  expect(await status()).toBe(403)
  await disable(null)

  await db
    .update(wordLinks)
    .set({ usedAt: sql`now() - interval '25 hours'` })
    .where(eq(wordLinks.userId, userId))
  expect(await status()).toBe(404)
  // Asking for it again brings the same address back.
  expect(await open(id)).toBe(path)
  expect(await status()).toBe(200)

  await put(path, newContent())
  const { saved } = await stateOf(id)
  const ended = await send<WordState>(writer, "DELETE", `/memos/${id}/in-word`)
  expect(ended.status).toBe(200)
  // The page may not have heard of this one yet.
  expect(ended.body).toMatchObject({ isOpen: false, saved: { id: saved!.id } })
  expect(await status()).toBe(404)
  expect(await open(id)).not.toBe(path)
})

it("opens only for the one who prepares it", async () => {
  const { id } = await prepare()
  for (const person of [first, second, admin, 1]) {
    for (const method of ["GET", "POST", "DELETE"]) {
      const { status } = await send(person, method, `/memos/${id}/in-word`)
      expect(status).toBe(404)
    }
  }
  const wrong = `/api/word/${"0".repeat(32)}/Memo.docx`
  expect((await ask(wrong, { method: "GET" })).status).toBe(404)
  expect(await put(wrong, newContent())).toBe(404)
})

it("makes names that Word can open", () => {
  expect(nameInAddress("Rent 50% #3.docx")).toBe("Rent%2050_%20_3.docx")
  expect(nameInAddress(`${"ভাড়া ".repeat(30)}.docx`)).toBe("Memo.docx")
})
