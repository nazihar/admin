import { drizzle } from "drizzle-orm/node-postgres"
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core"
import { Client } from "pg"

export type Database = PgDatabase<PgQueryResultHKT>

export type OpenDatabase = { db: Database; close: () => Promise<void> }

/** One connection for each request, closed afterwards so Neon can sleep. */
export async function connect(url: string): Promise<OpenDatabase> {
  const client = new Client({ connectionString: url })
  await client.connect()
  return { db: drizzle({ client }), close: () => client.end() }
}
