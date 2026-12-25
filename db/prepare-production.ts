import { addFirstAdmin, prepare } from "./prepare"

/** Never adds made-up people. */
await prepare(process.env.DATABASE_URL ?? "", async (db) => {
  const email = (process.env.ADMIN_EMAIL ?? "").trim()
  if (await addFirstAdmin(db, email)) {
    console.log("Gave the owner the first login.")
  }
})
