import { count, desc, eq, sql } from "drizzle-orm"

import {
  attachedFiles,
  backups,
  files,
  memoFiles,
  memoTemplateFiles,
  usageReadings,
} from "../db/schema"
import {
  limitNames,
  type FileOwner,
  type FilesUsage,
  type Usage,
} from "../shared/limits"
import { requireAdmin, type Actor } from "./actor"
import type { Database } from "./database"
import { isThere } from "./files"

/** The latest reading of each free limit, and the latest good backup. */
export async function getUsage(
  db: Database,
  actor: Actor
): Promise<Usage & { files: FilesUsage }> {
  requireAdmin(actor)
  return { ...(await readUsage(db)), files: await readFiles(db) }
}

const largestShown = 5

/** Counted now, unlike the readings of the night. */
async function readFiles(db: Database): Promise<FilesUsage> {
  // A repeating task shares its files, and they are stored once.
  const owners = db
    .selectDistinctOn([attachedFiles.fileId])
    .from(attachedFiles)
    .orderBy(attachedFiles.fileId)
    .as("owners")
  const place = sql<FileOwner>`case
    when ${files.removedAt} is not null then 'removed'
    when ${owners.leaveRequestId} is not null then 'leave'
    when ${owners.equipmentId} is not null then 'equipment'
    when ${owners.officeRequestId} is not null then 'office'
    when ${owners.noticeId} is not null then 'notice'
    when ${owners.taskId} is not null then 'task'
    when exists (select 1 from ${memoFiles}
      where ${memoFiles.fileId} = ${files.id}) then 'memo'
    when exists (select 1 from ${memoTemplateFiles}
      where ${memoTemplateFiles.fileId} = ${files.id}) then 'memo'
    else 'document' end`
  const places = await db
    .select({
      place,
      count: count(),
      size: sql`sum(${files.size})`.mapWith(Number),
    })
    .from(files)
    .leftJoin(owners, eq(owners.fileId, files.id))
    .groupBy(sql`1`)
    .orderBy(sql`3 desc`)
  const largest = await db
    .select({
      id: files.id,
      place,
      size: files.size,
      addedAt: files.createdAt,
    })
    .from(files)
    .leftJoin(owners, eq(owners.fileId, files.id))
    .where(isThere)
    .orderBy(desc(files.size))
    .limit(largestShown)
  return {
    places,
    largest: largest.map((file) => ({
      ...file,
      addedAt: file.addedAt.toISOString(),
    })),
  }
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
