import { allows, hasWords } from "@/lib/address-filters"
import type { EmployeeSummary } from "../../shared/employees"

/** Without choices, a filter lets everyone through. */
export type Filters = {
  search: string
  departments: string[]
  locations?: string[]
  statuses?: string[]
}

type Findable = Pick<EmployeeSummary, "code" | "fullName" | "department"> &
  Partial<EmployeeSummary>

export const findEmployees = <Person extends Findable>(
  people: Person[],
  { search, departments, locations = [], statuses = [] }: Filters
): Person[] =>
  people.filter(
    (person) =>
      allows(departments, person.department) &&
      allows(locations, person.location) &&
      allows(statuses, person.status) &&
      hasWords(
        search,
        person.code,
        person.fullName,
        person.designation,
        person.department,
        person.companyEmail,
        person.workPhone
      )
  )
