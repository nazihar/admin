import { createApp } from "./app"
import { connect } from "./database"

export default createApp({
  // Sign-in is not connected yet, so nobody gets past this point.
  identify: () => Promise.resolve(null),
  openDatabase: (env) => {
    if (!env.DATABASE_URL) throw new Error("DATABASE_URL is missing")
    return connect(env.DATABASE_URL)
  },
})
