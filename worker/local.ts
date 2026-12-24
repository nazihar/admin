import { parse } from "hono/utils/cookie"

import { createApp } from "./app"
import { connect } from "./database"

const localHosts = ["localhost", "127.0.0.1"]

// Used by wrangler.local.jsonc only, never published. Anyone can claim to be
// anyone here, so it works only with a database on this machine.
export default createApp({
  /** The "sample-person" cookie chooses who is signed in. HR is the default. */
  identify: (request) => {
    const cookies = parse(request.headers.get("Cookie") ?? "")
    return Promise.resolve(cookies["sample-person"] ?? "sample-1")
  },
  openDatabase: ({ DATABASE_URL: url = "" }) => {
    if (!URL.canParse(url) || !localHosts.includes(new URL(url).hostname)) {
      throw new Error("The local app needs a local database")
    }
    return connect(url)
  },
})
