export const customFieldKinds = ["text", "date", "choice"] as const
export type CustomFieldKind = (typeof customFieldKinds)[number]

export type CustomField = {
  id: string
  name: string
  kind: CustomFieldKind
  /** For a list to choose from. Empty for the other kinds. */
  choices: string[]
  /** Otherwise only HR sees it. */
  employeeCanSee: boolean
  active: boolean
}

/** A field on someone's record, with their answer. */
export type CustomAnswer = Pick<
  CustomField,
  "id" | "name" | "kind" | "choices"
> & { value: string | null }
