import type { UserName } from "./users"
import type { PersonLink } from "./employees"

/** What the tool can fill in by itself. A template writes it as [Full name]. */
export const letterFields = [
  "Today",
  "Full name",
  "Employee ID",
  "Designation",
  "Department",
  "Work location",
  "Manager",
  "Joining date",
  "Probation ends",
  "Last day",
  "Present address",
] as const
export type LetterField = (typeof letterFields)[number]

/** Only when a template uses this one are private details read. */
export const privateLetterField: LetterField = "Present address"

const blanks = /\[([^[\]\n]{1,60})\]/g

/** Parts without a value stay as they are, so HR can see what is missing. */
export const fillIn = (
  body: string,
  values: Partial<Record<LetterField, string | null>>
): string =>
  body.replace(
    blanks,
    (blank, name: string) => values[name as LetterField] ?? blank
  )

/** The parts that still have to be filled in, each once. */
export const openBlanks = (text: string): string[] => [
  ...new Set(text.match(blanks) ?? []),
]

export type LetterTemplate = {
  id: string
  name: string
  body: string
  active: boolean
}

export type LetterText = { title: string; body: string }

export type LetterSummary = { id: string; title: string; writtenAt: string }

export type LetterDetails = LetterText & {
  id: string
  employee: PersonLink
  writtenAt: string
  writtenBy: UserName
}
