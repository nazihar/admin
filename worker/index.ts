import { Hono } from "hono"
import { secureHeaders } from "hono/secure-headers"

const app = new Hono<{ Bindings: Env }>().basePath("/api")

app.use(
  secureHeaders({
    contentSecurityPolicy: { defaultSrc: ["'none'"] },
    xFrameOptions: "DENY",
  })
)

// Employee data must never be kept by a browser or a proxy.
app.use(async (c, next) => {
  await next()
  c.header("Cache-Control", "no-store")
})

app.get("/health", (c) => c.json({ ok: true, environment: c.env.APP_ENV }))

app.notFound((c) => c.json({ error: "Not found" }, 404))

app.onError((error, c) => {
  // Log the kind of error only: messages can contain personal data.
  console.error("Unhandled error", { name: error.name, path: c.req.path })
  return c.json({ error: "Something went wrong" }, 500)
})

export default app
