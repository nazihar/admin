import {
  freeLimits,
  shareUsed,
  usageLevels,
  type LimitName,
} from "../../shared/limits"

export const limitLabels: Record<LimitName, string> = {
  neon_hours: "Database running time",
  neon_database: "Database size",
  neon_transfer: "Data sent by the database",
  cloudflare_requests: "Requests to the site",
  emails: "Emails sent",
  cloudflare_backups: "Stored backups",
}

/** What happens if the limit is reached. No plan charges by itself. */
export const limitConsequences: Record<LimitName, string> = {
  neon_hours: "At the limit, the tool stops until next month.",
  neon_database: "At the limit, nothing new can be saved.",
  neon_transfer: "At the limit, the tool stops until next month.",
  cloudflare_requests: "At the limit, the tool stops until 6 AM.",
  emails: "At the limit, emails wait until the next day.",
  cloudflare_backups: "At the limit, new backups fail.",
}

const periodWords = { month: "this month", day: "on the busiest day this week" }

export const percent = (share: number) => `${Math.floor(share * 100)}%`

const count = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 })

export function formatBytes(bytes: number): string {
  const megabytes = bytes / 1024 ** 2
  if (megabytes < 1) return `${count.format(bytes / 1024)} KB`
  return megabytes >= 1024
    ? `${count.format(megabytes / 1024)} GB`
    : `${count.format(megabytes)} MB`
}

/** Such as "12.5 of 100 hours this month". */
export function usedWords(name: LimitName, used: number): string {
  const { unit, most, period } = freeLimits[name]
  const amounts =
    unit === "bytes"
      ? `${formatBytes(used)} of ${formatBytes(most)}`
      : `${count.format(used)} of ${count.format(most)} ${unit}`
  return period ? `${amounts} ${periodWords[period]}` : amounts
}

export function usageStatus(name: LimitName, used: number | null) {
  if (used === null) return "unknown"
  const share = shareUsed(name, used)
  if (share >= usageLevels.urgent) return "almost"
  return share >= usageLevels.warn ? "near" : "below"
}
