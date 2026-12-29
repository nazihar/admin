import { describe, expect, it, vi } from "vitest"

import worker, { Server } from "./index"

// Exists only at Cloudflare. The browser tests run the real one.
vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    ctx: unknown
    env: unknown
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx
      this.env = env
    }
  },
}))

const env = {
  APP_ENV: "test",
  VERSION: { id: "made-up" },
  SERVER: {
    idFromName: (name: string) => name,
    get: () => new Server({} as DurableObjectState, env),
  },
} as unknown as Env
const get = (path: string) =>
  worker.fetch(
    new Request(`http://localhost${path}`),
    env,
    {} as ExecutionContext
  )

describe("API", () => {
  it("reports its health and environment", async () => {
    const response = await get("/api/health")

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true, environment: "test" })
  })

  it("gives nothing to someone who is not signed in", async () => {
    const response = await get("/api/employees")

    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({ error: "not_signed_in" })
  })

  it("tells browsers not to store or frame any answer", async () => {
    for (const path of ["/api/health", "/api/unknown"]) {
      const response = await get(path)

      expect(response.headers.get("Cache-Control")).toBe("no-store")
      expect(response.headers.get("X-Frame-Options")).toBe("DENY")
    }
  })
})
