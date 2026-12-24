// Made-up people for trying the screens. Never replace these with real employees.
export type SamplePerson = {
  id: string
  name: string
  designation: string
  department: string
  location: string
  email: string
  status: "Active" | "On probation" | "On leave"
}

export const departments = ["Accounts", "HR", "IT", "Operations", "Sales"]

export const samplePeople: SamplePerson[] = [
  ["Ayesha Sample", "HR Manager", "HR", "Active"],
  ["Babul Example", "Accountant", "Accounts", "Active"],
  ["Champa Testwala", "Software Engineer", "IT", "On probation"],
  ["Dipu Placeholder", "Sales Executive", "Sales", "Active"],
  ["Esha Demo", "Operations Lead", "Operations", "On leave"],
  ["Farid Specimen", "Support Engineer", "IT", "Active"],
  ["Gita Mockup", "Senior Accountant", "Accounts", "Active"],
  ["Hasan Dummyname-Longsurname", "Regional Sales Manager", "Sales", "Active"],
].map(([name, designation, department, status], index) => ({
  id: `NZ-${String(index + 1).padStart(4, "0")}`,
  name,
  designation,
  department,
  location: "Head office",
  email: `person${index + 1}@example.com`,
  status: status as SamplePerson["status"],
}))

export function findPeople(
  people: SamplePerson[],
  search: string,
  department: string | null
) {
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean)

  return people.filter((person) => {
    if (department && person.department !== department) return false

    const text =
      `${person.id} ${person.name} ${person.designation} ${person.department}`.toLowerCase()
    return words.every((word) => text.includes(word))
  })
}
