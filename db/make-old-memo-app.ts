import { Client } from "pg"

import { makeOldApp } from "./sample-old-memo-app"

/**
 * Fills a made-up server of the old memo app, to try the whole way. Its people
 * are some of the test site's own, and the owner is the one who signs last.
 */
const [, , folder] = process.argv
const client = new Client({
  connectionString: process.env.MADE_UP_DATABASE_URL,
})
await client.connect()
const [writer, first, owner, third] = [3, 4, 1, 8].map(
  (person) => `person${person}@example.com`
)
await makeOldApp(client, folder, [
  writer,
  first,
  owner,
  third,
  "stranger@example.com",
])
await client.end()
