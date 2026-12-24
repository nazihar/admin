import { formatEmployeeCode } from "../../shared/employee-code"
import type { Status } from "./status"

// Made-up people for trying the screens. Never replace these with real employees.
export const employmentStatuses = [
  "confirmed",
  "probation",
  "notice",
  "left",
] as const satisfies Status[]

export type SamplePerson = {
  number: number
  id: string
  name: string
  designation: string
  department: string
  location: string
  email: string
  joined: string
  status: (typeof employmentStatuses)[number]
}

export const departments = ["Accounts", "HR", "IT", "Operations", "Sales"]

export const designations = [
  "Accountant",
  "HR Manager",
  "Operations Lead",
  "Regional Sales Manager",
  "Sales Executive",
  "Senior Accountant",
  "Software Engineer",
  "Support Engineer",
]

const rows: [
  name: string,
  designation: string,
  department: string,
  status: SamplePerson["status"],
][] = [
  ["Ayesha Sample", "HR Manager", "HR", "confirmed"],
  ["Babul Example", "Accountant", "Accounts", "confirmed"],
  ["Champa Testwala", "Software Engineer", "IT", "probation"],
  ["Dipu Placeholder", "Sales Executive", "Sales", "confirmed"],
  ["Esha Demo", "Operations Lead", "Operations", "notice"],
  ["Farid Specimen", "Support Engineer", "IT", "confirmed"],
  ["Gita Mockup", "Senior Accountant", "Accounts", "left"],
  [
    "Hasan Dummyname-Longsurname",
    "Regional Sales Manager",
    "Sales",
    "confirmed",
  ],
]

export const samplePeople: SamplePerson[] = rows.map(
  ([name, designation, department, status], index) => ({
    number: index + 1,
    id: formatEmployeeCode(index + 1),
    name,
    designation,
    department,
    location: "Head office",
    email: `person${index + 1}@example.com`,
    joined: `${index + 1} January 2026`,
    status,
  })
)

export function initials(name: string) {
  return name
    .split(" ")
    .slice(0, 2)
    .map((word) => word.charAt(0))
    .join("")
}

export type Filters = {
  search: string
  /** Empty means every department. */
  departments: string[]
  /** Empty means every status. */
  statuses: string[]
}

export function findPeople(people: SamplePerson[], filters: Filters) {
  const words = filters.search.toLowerCase().split(/\s+/).filter(Boolean)
  const allows = (chosen: string[], value: string) =>
    chosen.length === 0 || chosen.includes(value)

  return people.filter((person) => {
    const text =
      `${person.id} ${person.name} ${person.designation} ${person.department}`.toLowerCase()
    return (
      allows(filters.departments, person.department) &&
      allows(filters.statuses, person.status) &&
      words.every((word) => text.includes(word))
    )
  })
}
