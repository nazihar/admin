import type { EmployeeSummary } from "../../shared/employees"

export type Filters = {
  search: string
  /** Empty means every department. */
  departments: string[]
  /** Empty means every status. */
  statuses: string[]
}

type Findable = Pick<EmployeeSummary, "code" | "fullName" | "department"> &
  Partial<Pick<EmployeeSummary, "designation" | "status">>

export function findEmployees<Person extends Findable>(
  people: Person[],
  filters: Filters
): Person[] {
  const words = filters.search.toLowerCase().split(/\s+/).filter(Boolean)
  const allows = (chosen: string[], value: string | null | undefined) =>
    chosen.length === 0 || (value != null && chosen.includes(value))

  return people.filter((person) => {
    const text = [
      person.code,
      person.fullName,
      person.designation,
      person.department,
    ]
      .join(" ")
      .toLowerCase()
    return (
      allows(filters.departments, person.department) &&
      allows(filters.statuses, person.status) &&
      words.every((word) => text.includes(word))
    )
  })
}
