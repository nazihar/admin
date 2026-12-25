// One full sign-in on the published test site, as a made-up person. The log is
// public, so it shows status codes and times only.
import { createHash, randomUUID } from "node:crypto"
import { Client } from "pg"

const site = "https://admin-test.licence-7e7.workers.dev"
const email = "person2@example.com"
const db = new Client({ connectionString: process.env.TEST_DATABASE_URL })
await db.connect()
const send = async (
  path,
  { body, cookie, method = body ? "POST" : "GET" } = {}
) => {
  const started = Date.now()
  const response = await fetch(`${site}/api${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(cookie && { Cookie: cookie }),
    },
    body: body && JSON.stringify(body),
  })
  const data = await response.json().catch(() => null)
  const all = response.headers.getSetCookie()[0] ?? ""
  console.log(
    path,
    response.status,
    `${Date.now() - started} ms`,
    data?.error ?? ""
  )
  return {
    data,
    status: response.status,
    cookie: all.split(";")[0],
    flags: all.replace(/=[^;]*/, ""),
  }
}
try {
  const { rows: before } = await db.query(
    "select auth_user_id from users where email=$1",
    [email]
  )
  if (before[0].auth_user_id !== null) throw new Error("person2 is in use")

  await send("/sign-in/code", { body: { email } })
  const { rows } = await db.query(
    `select value from neon_auth.verification where identifier like $1 order by "createdAt" desc limit 1`,
    [`%${email}`]
  )
  const stored = String(rows[0]?.value).split(":")[0]
  let code = "none"
  for (let n = 0; n < 1e6 && code === "none"; n++) {
    const guess = String(n).padStart(6, "0")
    if (createHash("sha256").update(guess).digest("base64url") === stored)
      code = guess
  }
  const password = randomUUID()
  await send("/sign-in/password", { body: { email, code: "000001", password } })
  const { cookie, flags } = await send("/sign-in/password", {
    body: { email, code, password },
  })
  console.log("cookie", flags)
  const me = await send("/me", { cookie })
  console.log("is person2", me.data?.email === email)
  for (const path of [
    "/home",
    "/employees",
    "/requests",
    "/leave-calendar?month=2026-12",
    "/users",
  ]) {
    await send(path, { cookie })
  }
  await send("/sign-in", { body: { email, password: "wrong password" } })
  const again = await send("/sign-in", { body: { email, password } })
  await send("/sign-out", { body: {}, cookie })
  await send("/me", { cookie })
  await db.query("update users set disabled_at=now() where email=$1", [email])
  console.log("switched off")
  await send("/me", { cookie: again.cookie })
} finally {
  // Puts everything back the way it was. The activity log keeps its entries.
  await db.query(
    "update users set auth_user_id=null, disabled_at=null where email=$1",
    [email]
  )
  await db.query(
    "delete from sign_in_tries where user_id=(select id from users where email=$1)",
    [email]
  )
  await db.query("delete from neon_auth.user where email=$1", [email])
  await db.end()
}
