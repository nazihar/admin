import { createApp, runDaily, type Bindings } from "./app"
import { connect } from "./database"
import { neonAuth } from "./neon-auth"

const openDatabase = ({ DATABASE_URL: url }: Bindings) => {
  if (!url) throw new Error("DATABASE_URL is missing")
  return connect(url)
}

const app = createApp({
  connectAuth: ({ NEON_AUTH_URL: url, AUTH_ORIGIN: origin }) => {
    if (!url || !origin) throw new Error("NEON_AUTH_URL is missing")
    return neonAuth(url, origin)
  },
  openDatabase,
})

export default {
  fetch: app.fetch,
  scheduled: (_event, env) => runDaily(env, openDatabase),
} satisfies ExportedHandler<Env>
