import type { FilePlace } from "./files"

export const limitUnits = [
  "hours",
  "bytes",
  "requests",
  "emails",
  "ms",
  "GB-s",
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
  // To all Durable Objects: the app, the attendance device and sign-in.
  cloudflare_objects: { unit: "requests", most: 100_000, period: "day" },
  // One Durable Object that runs all day uses 11,059 of them.
  cloudflare_running: { unit: "GB-s", most: 13_000, period: "day" },
  // For one request. Cloudflare often allows more, so this only shows the time
  // that 99 in 100 requests stay within.
  cloudflare_time: { unit: "ms", most: 10, period: "request" },
  // For taking too long or too much memory. One is already too many.
  cloudflare_stopped: { unit: "requests", most: 1, period: "week" },
  // Also 3,000 a month, which 100 a day hardly passes.
  emails: { unit: "emails", most: 100, period: "day" },
  cloudflare_backups: { unit: "bytes", most: 1024 ** 3, period: null },
} as const satisfies Record<
  string,
  {
    unit: (typeof limitUnits)[number]
    most: number
    period: "month" | "week" | "day" | "request" | null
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

/** The share that a warning is about. Going over in computing time isn't. */
export const shareToWarnAbout = (name: LimitName, used: number | null) =>
  name === "cloudflare_time" ? 0 : shareUsed(name, used ?? 0)

export const limitLabels: Record<LimitName, string> = {
  neon_hours: "Database running time",
  neon_database: "Database size",
  neon_transfer: "Data sent by the database",
  neon_files: "Stored files",
  neon_files_transfer: "Data sent by file storage",
  cloudflare_requests: "Requests to the site",
  cloudflare_objects: "Requests inside the server",
  cloudflare_running: "Server running time",
  cloudflare_time: "Computing time for each request",
  cloudflare_stopped: "Requests that Cloudflare stopped",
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
  cloudflare_objects:
    "At the limit, people can look things up but save nothing until 6 AM.",
  cloudflare_running:
    "At the limit, people can look things up but save nothing until 6 AM.",
  cloudflare_time:
    "Cloudflare often allows more. You'll see a warning once it stops requests.",
  cloudflare_stopped:
    "They needed too much computing time, so a page didn't open or a change wasn't saved.",
  emails: "At the limit, emails wait until the next day.",
  cloudflare_backups: "At the limit, new backups fail.",
}

/** Such as "72% used". Of stopped requests, the number says more. */
export const shareWords = (name: LimitName, share: number) =>
  name === "cloudflare_stopped"
    ? `${share} this week`
    : `${percent(share)} used`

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
