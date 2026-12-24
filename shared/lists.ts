/** The lists HR keeps in settings. Entries are switched off, never deleted. */
export const listNames = [
  "departments",
  "designations",
  "locations",
  "equipmentTypes",
] as const
export type ListName = (typeof listNames)[number]

/** The lists that a job uses, which an import can add to. */
export const jobListNames = [
  "departments",
  "designations",
  "locations",
] as const satisfies readonly ListName[]
export type JobListName = (typeof jobListNames)[number]

export type ListEntry = { id: string; name: string; active: boolean }
export type Lists = Record<ListName, ListEntry[]>
