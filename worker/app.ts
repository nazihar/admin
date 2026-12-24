import { Hono } from "hono"
import { csrf } from "hono/csrf"
import { HTTPException } from "hono/http-exception"
import { routePath } from "hono/route"
import { secureHeaders } from "hono/secure-headers"

import { refusalStatus, type RefusalBody } from "../shared/refusals"
import { findActor, type Actor } from "./actor"
import type { Database, OpenDatabase } from "./database"
import {
  addEmployee,
  getEmployee,
  getMe,
  getNewEmployeeOptions,
  listEmployees,
} from "./employees"
import { Refusal } from "./refusal"
import { officeToday } from "./today"

export type Bindings = {
  APP_ENV: string
  /** A secret, so it is not in wrangler.jsonc. */
  DATABASE_URL?: string
}

type Services = {
  /** The sign-in service's ID for whoever sent this request, once confirmed. */
  identify: (request: Request, env: Bindings) => Promise<string | null>
  openDatabase: (env: Bindings) => Promise<OpenDatabase>
}

export function createApp({ identify, openDatabase }: Services) {
  const app = new Hono<{
    Bindings: Bindings
    Variables: { db: Database; actor: Actor; today: string }
  }>().basePath("/api")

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

  app.use(csrf())

  app.get("/health", (c) => c.json({ ok: true, environment: c.env.APP_ENV }))

  // Everything below needs a signed-in person whom HR has invited.
  app.use(async (c, next) => {
    const authUserId = await identify(c.req.raw, c.env)
    if (authUserId === null) throw new Refusal("not_signed_in")

    const { db, close } = await openDatabase(c.env)
    try {
      const today = officeToday()
      const actor = await findActor(db, authUserId, today)
      if (!actor) throw new Refusal("not_signed_in")

      c.set("db", db)
      c.set("today", today)
      c.set("actor", actor)
      await next()
    } finally {
      await close()
    }
  })

  app.get("/me", async (c) => c.json(await getMe(c.var.db, c.var.actor)))

  app.get("/employees", async (c) =>
    c.json(await listEmployees(c.var.db, c.var.actor, c.var.today))
  )

  app.post("/employees", async (c) => {
    const input: unknown = await c.req.json().catch(() => null)
    return c.json(await addEmployee(c.var.db, c.var.actor, input), 201)
  })

  app.get("/employees/new", async (c) =>
    c.json(await getNewEmployeeOptions(c.var.db, c.var.actor))
  )

  app.get("/employees/:code", async (c) =>
    c.json(
      await getEmployee(c.var.db, c.var.actor, c.req.param("code"), c.var.today)
    )
  )

  app.notFound((c) => {
    const body: RefusalBody = { error: "not_found" }
    return c.json(body, 404)
  })

  app.onError((error, c) => {
    if (error instanceof Refusal) {
      const body: RefusalBody = { error: error.code }
      if (error.fields.length > 0) body.fields = error.fields
      return c.json(body, refusalStatus[error.code])
    }
    if (error instanceof HTTPException) return error.getResponse()

    // Log the kind of error only: messages can contain personal data.
    console.error("Unhandled error", {
      name: error.name,
      route: routePath(c),
    })
    return c.json({ error: "Something went wrong" }, 500)
  })

  return app
}
