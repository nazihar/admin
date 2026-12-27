import { FormField } from "@/components/form-field"
import { SearchSelect } from "@/components/search-select"
import { fieldProblem } from "@/lib/api"
import type { PersonLink } from "../../shared/employees"

/** One of these people, whom the form sends as "person". */
export function EmployeeField({
  label = "Person",
  people,
  code,
  onChange,
  error,
  problem = "Choose someone who works here now.",
}: {
  label?: string
  people: PersonLink[]
  /** Who is chosen at the start. */
  code?: string | null
  onChange?: (code: string | null) => void
  error: Error | null
  problem?: string
}) {
  return (
    <FormField
      id="person"
      label={label}
      problem={fieldProblem(error, "person", problem)}
    >
      <SearchSelect
        id="person"
        placeholder="Search employees"
        people
        options={people.map(({ code, fullName }) => ({
          value: code,
          label: fullName,
          detail: code,
        }))}
        defaultValue={code}
        onChange={onChange}
        required
      />
    </FormField>
  )
}
