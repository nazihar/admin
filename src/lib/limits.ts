import {
  freeLimits,
  shareToWarnAbout,
  usageLevels,
  type LimitName,
} from "../../shared/limits"

const periodWords = {
  month: "this month",
  week: "this week",
  day: "on the busiest day this week",
  request: "for 99 in 100 requests this week",
}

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
  if (name === "cloudflare_stopped") return `${count.format(used)} this week`
  const { unit, most, period } = freeLimits[name]
  const amounts =
    unit === "bytes"
      ? `${formatBytes(used)} of ${formatBytes(most)}`
      : `${count.format(used)} of ${count.format(most)} ${unit}`
  return period ? `${amounts} ${periodWords[period]}` : amounts
}

export function usageStatus(name: LimitName, used: number | null) {
  if (used === null) return "unknown"
  const share = shareToWarnAbout(name, used)
  if (share >= usageLevels.urgent) return "almost"
  return share >= usageLevels.warn ? "near" : "below"
}
