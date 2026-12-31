import { createHash, randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"

import {
  bucketAddress,
  neonClient,
  neonFiles,
  region,
} from "../worker/file-store"

const env = (name: string) => (process.env[name] ?? "").trim()

/**
 * Makes the private bucket for files, lets only the site's own pages use it,
 * and then tries everything that the tool needs. The log is public, so it may
 * only say what was tried.
 */
async function prepareFiles() {
  const settings = {
    address: env("FILES_ADDRESS"),
    keyId: env("FILES_KEY_ID"),
    key: env("FILES_KEY"),
  }
  const site = env("SITE_ADDRESS")
  if (Object.values(settings).some((value) => !value)) {
    console.log("::notice::The key for files isn't set. See docs/setup.md.")
    return
  }

  const client = neonClient(settings)
  const bucket = bucketAddress(settings)
  if ((await client.fetch(bucket, { method: "HEAD" })).status === 404) {
    const place = `<CreateBucketConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><LocationConstraint>${region}</LocationConstraint></CreateBucketConfiguration>`
    must(
      "make the bucket",
      await client.fetch(bucket, { method: "PUT", body: place })
    )
  }
  const rule = `<CORSConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><CORSRule><AllowedOrigin>${site}</AllowedOrigin><AllowedMethod>GET</AllowedMethod><AllowedMethod>PUT</AllowedMethod><AllowedHeader>*</AllowedHeader><MaxAgeSeconds>3600</MaxAgeSeconds></CORSRule></CORSConfiguration>`
  must(
    "allow the site",
    await client.fetch(`${bucket}?cors`, {
      method: "PUT",
      body: rule,
      headers: {
        "Content-Type": "application/xml",
        "Content-MD5": createHash("md5").update(rule).digest("base64"),
      },
    })
  )

  // Small, because this runs at every publish, and what Neon sends counts
  // towards the free limit that the database shares.
  const content = crypto.getRandomValues(new Uint8Array(64 * 1024))

  const store = neonFiles(settings)
  const id = `check-${randomUUID()}`
  const put = (address: string, body: Uint8Array<ArrayBuffer>) =>
    fetch(address, { method: "PUT", body, headers: { Origin: site } })
  try {
    const address = await store.uploadAddress(id, content.length)
    check(
      "a file of another size is refused",
      !(await put(address, content.slice(1))).ok &&
        (await store.sizeOf(id)) === null
    )
    let started = Date.now()
    const uploaded = await put(address, content)
    must("upload a file", uploaded)
    console.log(`Uploading 64 KB took ${Date.now() - started} ms.`)
    check(
      "the site may read the answer",
      uploaded.headers.get("Access-Control-Allow-Origin") === site
    )
    check("the size is right", (await store.sizeOf(id)) === content.length)

    started = Date.now()
    const opened = await fetch(await store.openAddress(id))
    must("open the file", opened)
    const same = Buffer.from(await opened.arrayBuffer()).equals(content)
    console.log(`Opening it took ${Date.now() - started} ms.`)
    check("the content is the same", same)

    check(
      "nobody opens it without a private address",
      !(await fetch(`${bucket}/${id}`)).ok
    )
    const preflight = (origin: string) =>
      fetch(`${bucket}/${id}`, {
        method: "OPTIONS",
        headers: { Origin: origin, "Access-Control-Request-Method": "PUT" },
      })
    check("the site may upload", (await preflight(site)).ok)
    check(
      "other sites may not",
      !(await preflight("https://example.com")).headers.has(
        "Access-Control-Allow-Origin"
      )
    )
    check(
      "the site's own rules let its pages reach it",
      await isAllowed(bucket)
    )
  } finally {
    await store.remove(id)
  }
  check("a removed file is gone", (await store.sizeOf(id)) === null)
}

/**
 * Browsers follow the Content-Security-Policy in public/_headers. It is read
 * from the file, because a release checks this before its screens are published,
 * and at the first release nothing answers at the address yet.
 */
async function isAllowed(address: string): Promise<boolean> {
  const rules = await readFile(
    new URL("../public/_headers", import.meta.url),
    "utf8"
  )
  // The first policy is the one for every page.
  const [, allowed = ""] =
    /Content-Security-Policy:.*?connect-src ([^;\n]+)/.exec(rules) ?? []
  const { origin, hostname } = new URL(address)
  return allowed.split(" ").some((source) => {
    const [, end] = /^https:\/\/\*(\..+)$/.exec(source) ?? []
    return source === origin || (end !== undefined && hostname.endsWith(end))
  })
}

function must(what: string, { ok, status }: Response) {
  if (!ok) throw new Error(`Could not ${what}: status ${status}`)
}

/** Goes on after a failure, so that one try shows everything. */
function check(what: string, passed: boolean) {
  console.log(passed ? `Checked: ${what}.` : `::error::Not so: ${what}`)
  if (!passed) process.exitCode = 1
}

prepareFiles().catch((error: unknown) => {
  console.error(`::error::${(error as Error).message}`)
  process.exitCode = 1
})
