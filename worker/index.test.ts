import { describe, expect, it } from "vitest"

import app from "./index"

const env = { APP_ENV: "test" } as Env

describe("API", () => {
  it("reports its health and environment", async () => {
    const response = await app.request("/api/health", {}, env)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true, environment: "test" })
  })

  it("gives nothing to someone who is not signed in", async () => {
    const response = await app.request("/api/employees", {}, env)

    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({ error: "not_signed_in" })
  })

  it("tells browsers not to store or frame any answer", async () => {
    for (const path of ["/api/health", "/api/unknown"]) {
      const response = await app.request(path, {}, env)

      expect(response.headers.get("Cache-Control")).toBe("no-store")
      expect(response.headers.get("X-Frame-Options")).toBe("DENY")
    }
  })
})
