import type { ExportedPerson, ExportExtra } from "../../shared/export"
import { employmentTypeLabels } from "./labels"
import { recordForms } from "./record-fields"
import { statuses } from "./status"

type Column = [header: string, value: (person: ExportedPerson) => string | null]

const workColumns: Column[] = [
  ["Employee ID", ({ work }) => work.code],
  ["Full name", ({ work }) => work.fullName],
  ["Name in Bangla", ({ work }) => work.nameBangla],
  ["Company email", ({ work }) => work.companyEmail],
  ["Work phone", ({ work }) => work.workPhone],
  ["Joining date", ({ work }) => work.joiningDate],
  ["Department", ({ work }) => work.department],
  ["Designation", ({ work }) => work.designation],
  ["Work location", ({ work }) => work.location],
  [
    "Employment type",
    ({ work }) =>
      work.employmentType && employmentTypeLabels[work.employmentType],
  ],
  ["Status", ({ work }) => work.status && statuses[work.status].label],
  ["Reporting manager ID", ({ work }) => work.managerCode],
  ["Reporting manager", ({ work }) => work.managerName],
]

const fieldColumns = (part: "personalContact" | "personal"): Column[] =>
  recordForms[part].fields
    .filter(({ name }) => name !== "religion")
    .map(({ name, label }) => [label, (person) => person[part]?.[name] ?? null])

const extraColumns: Record<Exclude<ExportExtra, "customFields">, Column[]> = {
  left: [],
  personalContact: fieldColumns("personalContact"),
  emergencyContacts: [0, 1].flatMap((index): Column[] => {
    const title = `Emergency contact ${index + 1}`
    const contact = (person: ExportedPerson) =>
      person.emergencyContacts?.at(index)
    return [
      [`${title} name`, (person) => contact(person)?.name ?? null],
      [
        `${title} relationship`,
        (person) => contact(person)?.relationship ?? null,
      ],
      [`${title} phone`, (person) => contact(person)?.phone ?? null],
    ]
  }),
  personal: fieldColumns("personal"),
  religion: [["Religion", (person) => person.religion ?? null]],
}

/** Everyone has the same fields, so the first person names them. */
const customColumns = ([first]: ExportedPerson[]): Column[] =>
  (first?.customFields ?? []).map(({ name }, index) => [
    name,
    (person) => person.customFields?.[index].value ?? null,
  ])

/** The rows of the Excel file. The first one is the header. */
export function exportRows(
  people: ExportedPerson[],
  include: ExportExtra[]
): string[][] {
  const columns = [
    ...workColumns,
    ...include.flatMap((extra) =>
      extra === "customFields" ? customColumns(people) : extraColumns[extra]
    ),
  ]
  return [
    columns.map(([header]) => header),
    ...people.map((person) => columns.map(([, value]) => value(person) ?? "")),
  ]
}
