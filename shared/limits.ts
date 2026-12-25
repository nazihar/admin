export const limitUnits = ["hours", "bytes", "requests", "emails"] as const

/** What each free plan allows, read from its pages on 25 December 2026. */
export const freeLimits = {
  neon_hours: { unit: "hours", most: 100, period: "month" },
  neon_database: { unit: "bytes", most: 1024 ** 3, period: null },
  neon_transfer: { unit: "bytes", most: 5 * 1024 ** 3, period: "month" },
  cloudflare_requests: { unit: "requests", most: 100_000, period: "day" },
  // Also 3,000 a month, which 100 a day hardly passes.
  emails: { unit: "emails", most: 100, period: "day" },
  cloudflare_backups: { unit: "bytes", most: 1024 ** 3, period: null },
} as const satisfies Record<
  string,
  {
    unit: (typeof limitUnits)[number]
    most: number
    period: "month" | "day" | null
  }
>
export type LimitName = keyof typeof freeLimits
export const limitNames = Object.keys(freeLimits) as LimitName[]

/** Warn at 70%, and more urgently at 85%. */
export const usageLevels = { warn: 0.7, urgent: 0.85 }

export const shareUsed = (name: LimitName, used: number) =>
  used / freeLimits[name].most

export type Usage = {
  /** Empty if it couldn't be read yet. */
  limits: { name: LimitName; used: number | null; readAt: string | null }[]
  lastBackup: { name: string; at: string; size: number } | null
}
