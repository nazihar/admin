export const recordTabs = {
  profile: "Profile",
  job: "Job",
  documents: "Documents",
  notes: "Notes",
}
export type RecordTab = keyof typeof recordTabs

/** The forms that belong to another tab than the first. */
const tabOfForm: Record<string, RecordTab> = {
  employmentDates: "job",
  job: "job",
  status: "job",
  attendance: "job",
  "official-ids": "documents",
  consent: "documents",
  "withdraw-consent": "documents",
  letters: "documents",
  document: "documents",
  note: "notes",
}

export const tabOf = (form = ""): RecordTab | null =>
  Object.hasOwn(tabOfForm, form) ? tabOfForm[form] : null

/** Back to the record, on the tab that shows what a form changed. */
export function recordPath(code: string, form?: string): string {
  const tab = tabOf(form)
  return `/employees/${code}${tab ? `?tab=${tab}` : ""}`
}
