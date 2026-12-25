import { afterEach, expect, it, vi } from "vitest"

import { neonAuth } from "./neon-auth"
import { Refusal } from "./refusal"

const auth = neonAuth("https://auth.example/db/", "http://localhost:5173")
const user = { id: "one", email: "a@example.com", emailVerified: true }

function answer(...responses: Response[]) {
  const fetcher = vi.fn<typeof fetch>()
  for (const response of responses) fetcher.mockResolvedValueOnce(response)
  vi.stubGlobal("fetch", fetcher)
  return fetcher
}
afterEach(() => vi.unstubAllGlobals())

it("signs in and keeps only the session token", async () => {
  const fetcher = answer(
    Response.json(
      { user, token: "x" },
      {
        headers: {
          "Set-Cookie":
            "__Secure-neon-auth.session_token=abc.def%3D; Path=/; HttpOnly",
        },
      }
    )
  )
  const signedIn = await auth.signIn("a@example.com", "secret")
  expect(signedIn).toMatchObject({ token: "abc.def%3D", person: { id: "one" } })
  const [url, init] = fetcher.mock.calls[0]
  expect(url).toBe("https://auth.example/db/sign-in/email")
  expect(init).toMatchObject({ headers: { Origin: "http://localhost:5173" } })
})

it("finds a session, or nobody", async () => {
  const createdAt = "2026-12-25T10:00:00.000Z"
  const fetcher = answer(
    Response.json({ session: { createdAt }, user }),
    Response.json(null)
  )
  expect(await auth.find("abc.def%3D")).toEqual({
    id: "one",
    signedInAt: new Date(createdAt),
  })
  expect(fetcher.mock.calls[0][1]).toMatchObject({
    headers: { Cookie: "__Secure-neon-auth.session_token=abc.def%3D" },
  })
  expect(await auth.find("other")).toBeNull()
})

it("doesn't mind an account that is already there", async () => {
  const code = "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL"
  answer(Response.json({ code }, { status: 422 }))
  await auth.createAccount("a@example.com", "A")
  answer(Response.json({ code: "INVALID_ORIGIN" }, { status: 403 }))
  await expect(auth.createAccount("a@example.com", "A")).rejects.toThrow("403")
})

it("waits once when Neon is busy", async () => {
  const busy = () =>
    new Response(null, { status: 429, headers: { "X-Retry-After": "0.01" } })
  answer(busy(), Response.json({ success: true }))
  expect(await auth.setPassword("a@example.com", "1", "secret")).toBe(true)
  answer(busy(), busy())
  await expect(auth.signIn("a@example.com", "secret")).rejects.toThrow(Refusal)
})
