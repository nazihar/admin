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
  note: "notes",
}

/** Back to the record, on the tab that shows what a form changed. */
export function recordPath(code: string, form = ""): string {
  const tab = Object.hasOwn(tabOfForm, form) ? tabOfForm[form] : null
  return `/employees/${code}${tab ? `?tab=${tab}` : ""}`
}
