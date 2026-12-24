import { describe, expect, it } from "vitest"

import app from "./index"

const env = { APP_ENV: "test" } as Env

describe("API", () => {
  it("reports its health and environment", async () => {
    const response = await app.request("/api/health", {}, env)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true, environment: "test" })
  })

  it("answers unknown addresses with a JSON 404", async () => {
    const response = await app.request("/api/unknown", {}, env)

    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: "Not found" })
  })

  it("tells browsers not to store or frame any answer", async () => {
    for (const path of ["/api/health", "/api/unknown"]) {
      const response = await app.request(path, {}, env)

      expect(response.headers.get("Cache-Control")).toBe("no-store")
      expect(response.headers.get("X-Frame-Options")).toBe("DENY")
    }
  })
})
