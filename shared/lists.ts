/** The lists HR keeps in settings. Entries are switched off, never deleted. */
export const listNames = ["departments", "designations", "locations"] as const
export type ListName = (typeof listNames)[number]

export type ListEntry = { id: string; name: string; active: boolean }
export type Lists = Record<ListName, ListEntry[]>
