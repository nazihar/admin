import { createApp } from "./app"
import { connect } from "./database"
import { neonAuth } from "./neon-auth"

export default createApp({
  connectAuth: ({ NEON_AUTH_URL: url, AUTH_ORIGIN: origin }) => {
    if (!url || !origin) throw new Error("NEON_AUTH_URL is missing")
    return neonAuth(url, origin)
  },
  openDatabase: ({ DATABASE_URL: url }) => {
    if (!url) throw new Error("DATABASE_URL is missing")
    return connect(url)
  },
})
