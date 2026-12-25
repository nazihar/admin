// A trial of Neon sign-in, run by GitHub because the keys are only there. The
// log is public: it shows status codes and field names, never keys or addresses.
import { createHash, randomUUID } from "node:crypto"
import { Client } from "pg"

const env = (name) => (process.env[name] ?? "").trim()
const names = [
  "CLOUDFLARE_ACCOUNT_ID",
  "CLOUDFLARE_API_TOKEN",
  "TEST_DATABASE_URL",
  "TEST_NEON_AUTH_URL",
  "TEST_ID_KEY",
]
const missing = names.filter((name) => !env(name))
console.log("missing secrets:", missing.join(", ") || "none")
const base = env("TEST_NEON_AUTH_URL").replace(/\/+$/, "")
const databaseUrl = env("TEST_DATABASE_URL")
console.log("ID key is long enough:", env("TEST_ID_KEY").length >= 40)

const hosts = [base, databaseUrl]
  .filter((url) => URL.canParse(url))
  .flatMap((url) => {
    const { host, hostname, password, username } = new URL(url)
    return [host, hostname, hostname.split(".")[0], password, username]
  })
  .filter(Boolean)
const redact = (text) =>
  [...names.map(env), ...hosts]
    .filter((secret) => secret.length > 3)
    .reduce((all, secret) => all.replaceAll(secret, "[hidden]"), String(text))
const say = (...parts) =>
  console.log(
    redact(
      parts
        .map((part) => (typeof part === "string" ? part : JSON.stringify(part)))
        .join(" ")
    )
  )
const step = async (name, run) => {
  try {
    await run()
  } catch (error) {
    say(`FAILED ${name}:`, error.code ?? "", error.message)
  }
}

await step("cloudflare", async () => {
  const account = env("CLOUDFLARE_ACCOUNT_ID")
  for (const path of [
    "workers/scripts",
    "workers/subdomain",
    "storage/kv/namespaces",
  ]) {
    const response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${account}/${path}`,
      { headers: { Authorization: `Bearer ${env("CLOUDFLARE_API_TOKEN")}` } }
    )
    const body = await response.json()
    const { result, errors } = body
    say("cloudflare", path, response.status, {
      count: Array.isArray(result) ? result.length : undefined,
      hasName: Boolean(result?.subdomain),
      errors: errors?.map(({ code, message }) => [code, message]),
    })
  }
})

const db = new Client({ connectionString: databaseUrl })
let connected = false
await step("database", async () => {
  const { hostname } = new URL(databaseUrl)
  say("database region:", hostname.match(/[a-z]+-[a-z]+-\d/)?.[0] ?? "?", {
    pooled: hostname.includes("-pooler"),
  })
  await db.connect()
  connected = true
  const { rows } = await db.query("select current_setting('server_version') v")
  say("database version", rows)
  const tables = await db.query(
    `select table_schema s, count(*)::int n from information_schema.tables
     where table_schema not in ('pg_catalog','information_schema') group by 1`
  )
  say("tables", tables.rows)
  const columns = await db.query(
    `select table_name t, string_agg(column_name, ',' order by ordinal_position) c
     from information_schema.columns where table_schema='neon_auth' group by 1`
  )
  for (const { t, c } of columns.rows) say("  ", t, c)
  const users = await db.query("select count(*)::int n from neon_auth.user")
  say("accounts already there", users.rows)
})

const shape = (value) =>
  value && typeof value === "object"
    ? Object.fromEntries(
        Object.entries(value).map(([key, inner]) => [
          key,
          inner && typeof inner === "object" ? shape(inner) : typeof inner,
        ])
      )
    : typeof value
const origin = "http://localhost:5173"
const call = async (path, { body, cookie, headers } = {}) => {
  const started = Date.now()
  const response = await fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: {
      Origin: origin,
      ...(body && { "Content-Type": "application/json" }),
      ...(cookie && { Cookie: cookie }),
      ...headers,
    },
    body: body && JSON.stringify(body),
  })
  const text = await response.text()
  let data = text
  try {
    data = JSON.parse(text)
  } catch {
    /* not JSON */
  }
  const cookies = response.headers.getSetCookie()
  return {
    status: response.status,
    data,
    ms: Date.now() - started,
    cookie: cookies.map((one) => one.split(";")[0]).join("; "),
    cookieNames: cookies.map((one) => one.replace(/=[^;]*/, "")),
    limit: Object.fromEntries(
      [...response.headers].filter(([name]) => /rate|retry/.test(name))
    ),
  }
}
const problem = ({ data }) =>
  typeof data === "string"
    ? data.slice(0, 200)
    : { code: data?.code, message: data?.message }

const email = `trial-${randomUUID()}@example.com`
const password = randomUUID()
const newPassword = randomUUID()
let first

await step("sign-up", async () => {
  const wrongOrigin = await call("/sign-up/email", {
    body: { email, password, name: "Trial" },
    headers: { Origin: "https://stranger.example" },
  })
  say("sign-up from an unknown site", wrongOrigin.status, problem(wrongOrigin))
  first = await call("/sign-up/email", {
    body: { email, password, name: "Trial" },
  })
  say(
    "sign-up",
    first.status,
    first.ms,
    "ms",
    shape(first.data),
    first.cookieNames,
    first.status < 300 ? "" : problem(first)
  )
  const again = await call("/sign-up/email", {
    body: { email, password: newPassword, name: "Again" },
  })
  say("sign-up twice", again.status, problem(again))
})

await step("session", async () => {
  const session = await call("/get-session", { cookie: first.cookie })
  say("get-session", session.status, session.ms, "ms", shape(session.data))
  const { createdAt, expiresAt } = session.data?.session ?? {}
  say("session days", (Date.parse(expiresAt) - Date.parse(createdAt)) / 864e5)
  say("verified at sign-up", session.data?.user?.emailVerified)
  const none = await call("/get-session")
  say("without cookie", none.status, none.data)
  const forged = await call("/get-session", {
    cookie: first.cookie.slice(0, -6) + "AAAAA%3D",
  })
  say("forged cookie", forged.status, forged.data)
  const many = await Promise.all(
    Array.from({ length: 20 }, () =>
      call("/get-session", { cookie: first.cookie })
    )
  )
  const counts = {}
  for (const { status } of many) counts[status] = (counts[status] ?? 0) + 1
  say(
    "20 session checks at once",
    counts,
    "slowest",
    Math.max(...many.map(({ ms }) => ms)),
    "ms"
  )
})

await step("password code", async () => {
  const known = await call("/email-otp/request-password-reset", {
    body: { email },
  })
  say("ask for a code", known.status, known.data)
  const unknown = await call("/email-otp/request-password-reset", {
    body: { email: `trial-${randomUUID()}@example.com` },
  })
  say("ask for a code, unknown person", unknown.status, unknown.data)
  const { rows } = await db.query(
    `select value, "expiresAt" - now() as left from neon_auth.verification
     where identifier like $1 order by "createdAt" desc limit 1`,
    [`%${email}`]
  )
  const stored = String(rows[0]?.value ?? "").split(":")
  say(
    "stored code",
    stored.map((part) => part.length),
    "left",
    rows[0]?.left
  )
  // Only a scrambled code is saved. This account is ours, so try all of them.
  const hash = (text) => createHash("sha256").update(text).digest("base64url")
  let otp = "none"
  for (let n = 0; n < 1e6 && otp === "none"; n++) {
    const guess = String(n).padStart(6, "0")
    if (hash(guess) === stored[0]) otp = guess
  }
  say("code found", otp !== "none")
  const wrong = await call("/email-otp/reset-password", {
    body: { email, otp: "000000", password: newPassword },
  })
  say("wrong code", wrong.status, problem(wrong))
  const reset = await call("/email-otp/reset-password", {
    body: { email, otp, password: newPassword },
  })
  say("right code", reset.status, shape(reset.data), problem(reset))
  const old = await call("/get-session", { cookie: first.cookie })
  say(
    "old session still works after reset",
    Boolean(old.data?.user),
    "verified now",
    old.data?.user?.emailVerified
  )
  const signIn = await call("/sign-in/email", {
    body: { email, password: newPassword },
  })
  say(
    "sign-in with the new password",
    signIn.status,
    signIn.ms,
    "ms",
    shape(signIn.data),
    signIn.cookieNames,
    signIn.status < 300 ? "" : problem(signIn)
  )
  const others = await call("/revoke-other-sessions", {
    body: {},
    cookie: signIn.cookie,
  })
  say("sign out elsewhere", others.status, others.data)
  const after = await call("/get-session", { cookie: first.cookie })
  say("old session after that", after.status, shape(after.data))
  const out = await call("/sign-out", { body: {}, cookie: signIn.cookie })
  say("sign-out", out.status, out.data)
  const gone = await call("/get-session", { cookie: signIn.cookie })
  say("session after sign-out", gone.status, shape(gone.data))
})

await step("wrong passwords", async () => {
  const results = []
  for (let n = 0; n < 15; n++) {
    const tried = await call("/sign-in/email", {
      body: { email, password: "wrong password " + n },
      headers: { "X-Forwarded-For": `203.0.113.${n + 1}` },
    })
    results.push(tried.status)
    if (n === 0 || tried.status === 429)
      say("answer", tried.status, problem(tried), tried.limit)
    if (tried.status === 429) break
  }
  say("wrong passwords one after another", results)
  const right = await call("/sign-in/email", {
    body: { email, password: newPassword },
  })
  say("then the right one", right.status, problem(right))
})

if (connected) {
  await step("clean up", async () => {
    // Only accounts made by this trial.
    const { rowCount } = await db.query(
      `delete from neon_auth.user where email like 'trial-%@example.com'`
    )
    say("trial accounts removed", rowCount)
  })
  await db.end()
}
