import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { eq, inArray, sql } from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-postgres"
import { Client } from "pg"

import { encryptFile, fingerprintOf } from "../shared/file-encryption"
import type { Upload } from "../shared/files"
import type { MemoDetails, MemoSummary, OwnSignature } from "../shared/memos"
import { createApp } from "../worker/app"
import { connect } from "../worker/database"
import type { FileStore } from "../worker/file-store"
import { neonAuth } from "../worker/neon-auth"
import { moveOldApp, movePasswords } from "./move-old-memo-app"
import { readOldApp } from "./old-memo-app"
import { makeOldApp, samplePassword as password } from "./sample-old-memo-app"
import { employees, userRoles, users } from "./schema"

/**
 * Moves made-up people from a made-up old memo app, and lets them go on here:
 * they sign in with their old password, sign a memo that was waiting, and then
 * a new one, with the signature that moved. Neon's sign-in is the real one of
 * the test site. Everything else is on this machine, because the log of a real
 * site would keep these people for good. The log here is public.
 */

const secret = "made-up key for tests, long enough to be accepted"
const url = process.env.LOCAL_DATABASE_URL ?? ""
const stored = new Map<string, ArrayBuffer>()
const fileStore: FileStore = {
  uploadAddress: (id) => Promise.resolve(`https://files.example/${id}`),
  openAddress: (id) => Promise.resolve(`https://files.example/${id}`),
  sizeOf: (id) => Promise.resolve(stored.get(id)?.byteLength ?? null),
  read: (id) => Promise.resolve(stored.get(id)!),
  write: (id, { buffer }) => Promise.resolve(void stored.set(id, buffer)),
  remove: (id) => Promise.resolve(void stored.delete(id)),
}
const auth = neonAuth(
  process.env.TEST_NEON_AUTH_URL ?? "",
  // As AUTH_ORIGIN of the test site in wrangler.jsonc.
  "http://localhost:5173"
)
const app = createApp({
  connectAuth: () => auth,
  openDatabase: () => connect(url),
  fileStore,
})

type Visitor = { cookies: string }
async function ask<T>(
  { cookies }: Visitor,
  method: string,
  path: string,
  body?: unknown
) {
  const response = await app.request(
    `/api${path}`,
    {
      method,
      headers: { "Content-Type": "application/json", Cookie: cookies },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    { APP_ENV: "test", ID_ENCRYPTION_KEY: secret }
  )
  const text = await response.text()
  return {
    status: response.status,
    body: (text ? JSON.parse(text) : null) as T,
    cookies: response.headers
      .getSetCookie()
      .map((cookie) => cookie.split(";")[0])
      .join("; "),
  }
}

let step = "start"
function check(what: string, passed: boolean) {
  if (!passed) throw new Error(`Not so: ${what}`)
  console.log(`Checked: ${what}.`)
}

async function signIn(email: string): Promise<Visitor> {
  const nobody = { cookies: "" }
  const { status, cookies } = await ask(nobody, "POST", "/sign-in", {
    email,
    password,
  })
  check("a moved person signs in with their old password", status === 204)
  return { cookies }
}

async function readMemo(person: Visitor, id: string) {
  return (await ask<MemoDetails>(person, "GET", `/memos/${id}`)).body
}

/** The picture of each step that is signed is the person's moved one. */
async function hasOwnPicture(person: Visitor, memo: MemoDetails) {
  const own = await ask<OwnSignature>(person, "GET", "/signature")
  const [version] = memo.versions
  const pictures = await ask<Record<string, string>>(
    person,
    "GET",
    `/memos/${memo.id}/signatures/${version.id}`
  )
  return (
    !!own.body.image && Object.values(pictures.body).includes(own.body.image)
  )
}

async function signMemo(person: Visitor, id: string) {
  const { versions, isMyTurn } = await readMemo(person, id)
  if (!isMyTurn) throw new Error("Not so: it is their turn")
  const version = versions[0].id
  const sign = (typed: string) =>
    ask(person, "POST", `/memos/${id}/sign`, { version, password: typed })
  const wrong = await sign(`${password}!`)
  check("another password signs nothing", wrong.status >= 400)
  const right = await sign(password)
  check("the old password signs it", right.status === 204)
}

async function addFile(
  person: Visitor,
  id: string,
  kind: "word" | "pdf",
  name: string,
  type: string
) {
  const content = new TextEncoder().encode(`PK made-up ${kind}`).buffer
  const path = `/memos/${id}/${kind}`
  const { body } = await ask<Upload>(person, "POST", path, {
    name,
    type,
    size: content.byteLength,
    fingerprint: await fingerprintOf(content),
    ...(kind === "pdf" && { pages: 1 }),
  })
  stored.set(body.id, (await encryptFile(body.key, content)).buffer)
  await ask(person, "POST", `${path}/${body.id}/finish`)
}

const site = new Client({ connectionString: process.env.TEST_DATABASE_URL })
const local = new Client({ connectionString: url })
const oldApp = new Client({ connectionString: process.env.OLD_DATABASE_URL })
const folder = await mkdtemp(join(tmpdir(), "moved-people-"))
// Resend takes emails to these addresses and shows them to nobody.
const now = Date.now()
const addressOf = (name: string) => `delivered+moved-${name}-${now}@resend.dev`
const names = ["writer", "first", "second", "third"]
const addresses = names.map(addressOf)
try {
  await Promise.all([site.connect(), local.connect(), oldApp.connect()])
  const db = drizzle({ client: local })
  const accounts = drizzle({ client: site })
  try {
    step = "move the old app"
    const codes = ["NG-0003", "NG-0004", "NG-0002", "NG-0008"]
    for (const [index, code] of codes.entries()) {
      await db
        .update(employees)
        .set({ companyEmail: addresses[index] })
        .where(eq(employees.code, code))
    }
    // As on the live site, where most people never had a login.
    const logins = db
      .select({ id: users.id })
      .from(users)
      .innerJoin(employees, eq(employees.id, users.employeeId))
      .where(inArray(employees.code, codes))
    await db.delete(userRoles).where(inArray(userRoles.userId, logins))
    await db.delete(users).where(inArray(users.id, logins))
    await makeOldApp(oldApp, folder, [...addresses, "stranger@example.com"])
    const old = await readOldApp(oldApp, folder)
    const moved = await moveOldApp(db, { store: fileStore, secret }, old)
    check("the memos and logins moved", moved.memos === 7 && moved.logins === 4)
    const passwords = await movePasswords(db, auth, old, accounts)
    check("the passwords moved", passwords.moved === 3)

    step = "sign in"
    const writer = await signIn(addresses[0])
    const first = await signIn(addresses[1])
    const second = await signIn(addresses[2])

    step = "sign the memo that was waiting"
    const all = await ask<MemoSummary[]>(second, "GET", "/memos")
    const waiting = all.body.find(({ isMyTurn }) => isMyTurn)
    if (!waiting) throw new Error("Not so: a memo waits for them")
    await signMemo(second, waiting.id)
    const approved = await readMemo(writer, waiting.id)
    check("the waiting memo is approved", approved.status === "approved")
    check(
      "it has the signature that moved",
      await hasOwnPicture(second, approved)
    )

    step = "write and sign a new memo"
    const box = { page: 1, x: 0.1, y: 0.8, width: 0.2, height: 0.07 }
    const { body: created } = await ask<{ id: string }>(
      first,
      "POST",
      "/memos",
      {
        subject: "A new memo after the move",
        note: null,
        kind: "sign",
        box,
        approvers: [{ person: "NG-0002", box: { ...box, x: 0.5 } }],
        copied: [],
      }
    )
    await addFile(
      first,
      created.id,
      "word",
      "Memo.docx",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    )
    await addFile(first, created.id, "pdf", "Memo.pdf", "application/pdf")
    const sent = await ask(first, "POST", `/memos/${created.id}/publish`, {
      password,
    })
    check("a moved person signs and sends a new memo", sent.status === 204)
    await signMemo(second, created.id)
    const done = await readMemo(first, created.id)
    check("the new memo is approved", done.status === "approved")
    check(
      "it has the moved signatures of both",
      (await hasOwnPicture(first, done)) && (await hasOwnPicture(second, done))
    )
  } finally {
    await accounts.execute(
      sql`delete from neon_auth."user" where ${inArray(sql`email`, addresses)}`
    )
  }
} catch (error) {
  const { name, message, code, cause } = error as Error & { code?: string }
  const { code: causeCode } = (cause ?? {}) as { code?: string }
  const why = message.startsWith("Not so")
    ? message
    : `${name} ${code ?? causeCode ?? ""}`
  console.error(`::error::Could not ${step}. ${why}`)
  process.exitCode = 1
} finally {
  await Promise.all([site.end(), local.end(), oldApp.end()])
  await rm(folder, { recursive: true })
}
