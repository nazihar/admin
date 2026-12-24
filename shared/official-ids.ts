export const officialIdFields = ["nid", "passport", "tin"] as const
export type OfficialIdField = (typeof officialIdFields)[number]

/** New numbers to save, or null to remove one. The rest stay as they are. */
export type OfficialIdChanges = Partial<Record<OfficialIdField, string | null>>
