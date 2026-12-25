import { z } from "zod"

import type { AuthService } from "./auth-service"
import { Refusal } from "./refusal"

const cookieName = "__Secure-neon-auth.session_token"
const mostSecondsToWait = 5

const userSchema = z.object({
  id: z.string(),
  email: z.string(),
  emailVerified: z.boolean(),
})
const signInSchema = z.object({ user: userSchema })
const sessionSchema = z.object({
  session: z.object({ createdAt: z.coerce.date() }),
  user: userSchema,
})

type Call = { body?: Record<string, unknown>; token?: string }

/**
 * Neon's sign-in, called only by our server. Its address and tokens never reach
 * the browser. Its answers can hold personal data, so errors name the path only.
 */
export function neonAuth(url: string, origin: string): AuthService {
  const base = url.replace(/\/+$/, "")

  async function call(path: string, { body, token }: Call, retry = true) {
    const response = await fetch(base + path, {
      method: body ? "POST" : "GET",
      headers: {
        Origin: origin,
        ...(body && { "Content-Type": "application/json" }),
        ...(token && { Cookie: `${cookieName}=${token}` }),
      },
      body: body && JSON.stringify(body),
    })
    if (response.status !== 429) return response

    // Neon counts everyone in the office as one visitor, so a few people who
    // sign in at the same moment can meet this. It passes within seconds.
    const seconds = Number(response.headers.get("X-Retry-After"))
    if (!retry || !(seconds > 0 && seconds <= mostSecondsToWait)) {
      throw new Refusal("too_many_tries")
    }
    await new Promise((resolve) => setTimeout(resolve, seconds * 1000))
    return call(path, { body, token }, false)
  }

  const unexpected = (path: string, response: Response) =>
    new Error(`Neon sign-in answered ${response.status} to ${path}`)

  async function mustWork(path: string, options: Call) {
    const response = await call(path, options)
    if (!response.ok) throw unexpected(path, response)
    return response
  }

  return {
    async createAccount(email, name) {
      const path = "/sign-up/email"
      const password = crypto.randomUUID() + crypto.randomUUID()
      const response = await call(path, { body: { email, name, password } })
      if (response.ok) return
      const answer = z
        .object({ code: z.string() })
        .safeParse(await response.json().catch(() => null))
      if (!answer.data?.code.startsWith("USER_ALREADY_EXISTS")) {
        throw unexpected(path, response)
      }
    },

    async sendCode(email) {
      await mustWork("/email-otp/request-password-reset", { body: { email } })
    },

    async setPassword(email, code, password) {
      const path = "/email-otp/reset-password"
      const response = await call(path, {
        body: { email, otp: code, password },
      })
      if (response.status >= 500) throw unexpected(path, response)
      return response.ok
    },

    async signIn(email, password) {
      const path = "/sign-in/email"
      const response = await call(path, { body: { email, password } })
      if (response.status >= 500) throw unexpected(path, response)
      if (!response.ok) return null

      const token = response.headers
        .getSetCookie()
        .find((cookie) => cookie.startsWith(`${cookieName}=`))
        ?.slice(cookieName.length + 1)
        .split(";")[0]
      if (!token) throw new Error("Neon sign-in gave no session")
      const { user } = signInSchema.parse(await response.json())
      return { token, person: { ...user, signedInAt: new Date() } }
    },

    async find(token) {
      const response = await mustWork("/get-session", { token })
      const found = sessionSchema.nullable().parse(await response.json())
      return found && { id: found.user.id, signedInAt: found.session.createdAt }
    },

    async signOut(token) {
      await mustWork("/sign-out", { body: {}, token })
    },

    async signOutElsewhere(token) {
      await mustWork("/revoke-other-sessions", { body: {}, token })
    },
  }
}
