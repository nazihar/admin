import type { FilePlace } from "./files"

export const limitUnits = [
  "hours",
  "bytes",
  "requests",
  "emails",
  "ms",
] as const

/** What each free plan allows, read from its pages on 25 December 2026. */
export const freeLimits = {
  neon_hours: { unit: "hours", most: 100, period: "month" },
  neon_database: { unit: "bytes", most: 1024 ** 3, period: null },
  neon_transfer: { unit: "bytes", most: 5 * 1024 ** 3, period: "month" },
  neon_files: { unit: "bytes", most: 5 * 1024 ** 3, period: null },
  neon_files_transfer: {
    unit: "bytes",
    most: 5 * 1024 ** 3,
    period: "month",
  },
  cloudflare_requests: { unit: "requests", most: 100_000, period: "day" },
  // For one request. A few longer ones are fine, so this is about 99 in 100.
  cloudflare_time: { unit: "ms", most: 10, period: "request" },
  // Also 3,000 a month, which 100 a day hardly passes.
  emails: { unit: "emails", most: 100, period: "day" },
  cloudflare_backups: { unit: "bytes", most: 1024 ** 3, period: null },
} as const satisfies Record<
  string,
  {
    unit: (typeof limitUnits)[number]
    most: number
    period: "month" | "day" | "request" | null
  }
>
export type LimitName = keyof typeof freeLimits
export const limitNames = Object.keys(freeLimits) as LimitName[]

/** Warn at 70%, and more urgently at 85%. */
export const usageLevels = { warn: 0.7, urgent: 0.85 }

/** Neon doesn't say what happens at its limit, so new files stop before. */
export const stopUploadsAt = 0.95

export const shareUsed = (name: LimitName, used: number) =>
  used / freeLimits[name].most

export const limitLabels: Record<LimitName, string> = {
  neon_hours: "Database running time",
  neon_database: "Database size",
  neon_transfer: "Data sent by the database",
  neon_files: "Stored files",
  neon_files_transfer: "Data sent by file storage",
  cloudflare_requests: "Requests to the site",
  cloudflare_time: "Computing time for each request",
  emails: "Emails sent",
  cloudflare_backups: "Stored backups",
}

/** What happens if the limit is reached. No plan charges by itself. */
export const limitConsequences: Record<LimitName, string> = {
  neon_hours: "At the limit, the tool stops until next month.",
  neon_database: "At the limit, nothing new can be saved.",
  neon_transfer: "At the limit, the tool stops until next month.",
  neon_files:
    "At 95%, nobody can add files. From 70% on, move them to Microsoft 365.",
  neon_files_transfer:
    "At the limit, nobody can open files until next month. On the test site, the database counts in this too.",
  cloudflare_requests: "At the limit, the tool stops until 6 AM.",
  cloudflare_time: "Above the limit, some pages can fail to open.",
  emails: "At the limit, emails wait until the next day.",
  cloudflare_backups: "At the limit, new backups fail.",
}

export const percent = (share: number) => `${Math.floor(share * 100)}%`

/** What a file belongs to. Removed ones wait to be deleted. */
export type FileOwner = FilePlace | "document" | "memo" | "removed"

/** Without names or people: an admin may not know about a sick note. */
export type FilesUsage = {
  /** The most first. Removed files count until they are deleted. */
  places: { place: FileOwner; count: number; size: number }[]
  largest: { id: string; place: FileOwner; size: number; addedAt: string }[]
}

export type Usage = {
  /** Empty if it couldn't be read yet. */
  limits: { name: LimitName; used: number | null; readAt: string | null }[]
  lastBackup: { name: string; at: string; size: number } | null
}
