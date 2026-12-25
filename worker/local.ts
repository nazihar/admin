import { parse } from "hono/utils/cookie"

import { createApp } from "./app"
import type { AuthService, SignedIn } from "./auth-service"
import { connect } from "./database"

const localHosts = ["localhost", "127.0.0.1"]
const samplePassword = "made-up password"
const sampleCode = "123456"

/** person3@example.com is sample-3. */
function samplePerson(email: string): SignedIn {
  const id = email.replace(/^person(\d+)@.*$/, "sample-$1")
  return { id, email, emailVerified: true, signedInAt: new Date() }
}

/** Accepts one made-up password and code for everyone. Saves nothing. */
const sampleAuth: AuthService = {
  createAccount: () => Promise.resolve(),
  sendCode: () => Promise.resolve(),
  setPassword: (_email, code) => Promise.resolve(code === sampleCode),
  signIn: (email, password) => {
    const person = samplePerson(email)
    const isRight = password === samplePassword
    return Promise.resolve(isRight ? { token: person.id, person } : null)
  },
  find: (id) => Promise.resolve({ id, signedInAt: new Date() }),
  signOut: () => Promise.resolve(),
  signOutElsewhere: () => Promise.resolve(),
}

// Used by wrangler.local.jsonc only, never published. Anyone can claim to be
// anyone here, so it works only with a database on this machine.
export default createApp({
  connectAuth: () => sampleAuth,
  /** The "sample-person" cookie chooses who is signed in. HR is the default. */
  identify: (request) => {
    const cookies = parse(request.headers.get("Cookie") ?? "")
    const id =
      cookies["__Host-session"] ?? cookies["sample-person"] ?? "sample-1"
    return sampleAuth.find(id)
  },
  openDatabase: ({ DATABASE_URL: url = "" }) => {
    if (!URL.canParse(url) || !localHosts.includes(new URL(url).hostname)) {
      throw new Error("The local app needs a local database")
    }
    return connect(url)
  },
})
