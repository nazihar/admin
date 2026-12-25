import { desc } from "drizzle-orm"

import { backups, usageReadings } from "../db/schema"
import { limitNames, type Usage } from "../shared/limits"
import { requireAdmin, type Actor } from "./actor"
import type { Database } from "./database"

/** The latest reading of each free limit, and the latest good backup. */
export async function getUsage(db: Database, actor: Actor): Promise<Usage> {
  requireAdmin(actor)
  return readUsage(db)
}

/** They run every night, and GitHub can start them a few hours late. */
const hoursBetweenBackups = 30

export const isOverdue = (backup: { at: string }) =>
  Date.now() - Date.parse(backup.at) > hoursBetweenBackups * 60 * 60 * 1000

export async function readUsage(db: Database): Promise<Usage> {
  const readings = await db
    .selectDistinctOn([usageReadings.name])
    .from(usageReadings)
    .orderBy(usageReadings.name, desc(usageReadings.readAt))
  const [backup] = await db
    .select()
    .from(backups)
    .orderBy(desc(backups.at))
    .limit(1)

  return {
    limits: limitNames.map((name) => {
      const reading = readings.find((one) => one.name === name)
      return {
        name,
        used: reading?.used ?? null,
        readAt: reading?.readAt.toISOString() ?? null,
      }
    }),
    lastBackup: backup
      ? { name: backup.name, at: backup.at.toISOString(), size: backup.size }
      : null,
  }
}
