import type { SheetData } from "read-excel-file/universal-single-thread"

import {
  employeeCodePrefix,
  parseEmployeeNumber,
} from "../../shared/employee-code"
import type { CustomField } from "../../shared/custom-fields"
import { employmentTypes } from "../../shared/employment"
import type { ImportProblem } from "../../shared/import-result"
import { employmentTypeLabels } from "./labels"
import { recordForms } from "./record-fields"
import { statuses } from "./status"

export type ImportColumn = {
  field: string
  header: string
  required?: boolean
  kind: "text" | "tel" | "date" | "code" | "choice" | "amount"
  /** For the second sheet of the template. */
  help: string
  /** The value to send for each answer, in small letters. */
  choices?: Record<string, string>
}

export const choicesFrom = (entries: [value: string, label: string][]) =>
  Object.fromEntries(
    entries.map(([value, label]) => [label.toLowerCase(), value])
  )
const listed = (labels: string[]) => `One of: ${labels.join(", ")}`

const importedStatuses = ["probation", "confirmed", "notice"] as const
export const dateHelp = "A date, such as 31/12/2025 (day first)"

const mainColumns: ImportColumn[] = [
  {
    field: "number",
    header: "Employee ID",
    required: true,
    kind: "code",
    help: "Such as NZ-0001, or only the number",
  },
  {
    field: "fullName",
    header: "Full name",
    required: true,
    kind: "text",
    help: "As written on the NID",
  },
  {
    field: "nameBangla",
    header: "Name in Bangla",
    kind: "text",
    help: "The name in Bangla letters",
  },
  {
    field: "companyEmail",
    header: "Company email",
    required: true,
    kind: "text",
    help: "Different for each person, because they sign in with it",
  },
  {
    field: "primaryMobile",
    header: "Primary mobile",
    required: true,
    kind: "tel",
    help: "Such as 01000 000000",
  },
  {
    field: "joiningDate",
    header: "Joining date",
    required: true,
    kind: "date",
    help: dateHelp,
  },
  {
    field: "department",
    header: "Department",
    required: true,
    kind: "text",
    help: "A new name is added to your list",
  },
  {
    field: "designation",
    header: "Designation",
    required: true,
    kind: "text",
    help: "A new name is added to your list",
  },
  {
    field: "location",
    header: "Work location",
    kind: "text",
    help: "A new name is added to your list",
  },
  {
    field: "employmentType",
    header: "Employment type",
    required: true,
    kind: "choice",
    help: listed(employmentTypes.map((type) => employmentTypeLabels[type])),
    choices: choicesFrom(
      employmentTypes.map((type) => [type, employmentTypeLabels[type]])
    ),
  },
  {
    field: "status",
    header: "Status",
    required: true,
    kind: "choice",
    help: listed(importedStatuses.map((status) => statuses[status].label)),
    choices: choicesFrom(
      importedStatuses.map((status) => [status, statuses[status].label])
    ),
  },
  {
    field: "managerNumber",
    header: "Reporting manager ID",
    kind: "code",
    help: "The manager's employee ID. They can be in this file too",
  },
]

/** The optional columns have the same names as on the record. */
const recordColumns: ImportColumn[] = [
  ...recordForms.personalContact.fields,
  ...recordForms.personal.fields,
]
  .filter(({ name }) => name !== "primaryMobile")
  .map(({ name, label, kind, placeholder, choices }) => ({
    field: name,
    header: label,
    kind: kind === "tel" || kind === "date" ? kind : "text",
    help:
      kind === "date"
        ? dateHelp
        : choices
          ? listed(choices)
          : (placeholder ?? ""),
  }))

export const importColumns = [...mainColumns, ...recordColumns]

const customPrefix = "custom."

/** HR's own fields come after the usual columns, under their own names. */
export const columnsWith = (customFields: CustomField[]): ImportColumn[] => [
  ...importColumns,
  ...customFields
    .filter(({ active }) => active)
    .map(({ id, name, kind, choices }) => ({
      field: customPrefix + id,
      header: name,
      kind,
      help:
        kind === "date"
          ? dateHelp
          : kind === "choice"
            ? listed(choices)
            : "Your own field",
      choices: choicesFrom(choices.map((choice) => [choice, choice])),
    })),
]

/** Words that differ only in capitals and spaces are the same. */
export const plain = (value: unknown) =>
  String(value ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase()

type FileRows = {
  /** What stands in each row, by the field of its column. */
  values: Record<string, unknown>[]
  /** The row in Excel that each of them came from. */
  rows: number[]
  missingHeaders: string[]
  /** Columns that are not in the template, so they are left out. */
  ignoredHeaders: string[]
}

/** Reads the first sheet, without its empty rows and cells. */
export function readRows(sheet: SheetData, known: ImportColumn[]): FileRows {
  const [headers = [], ...lines] = sheet
  const columns = headers.map((header) =>
    known.find((column) => plain(column.header) === plain(header))
  )
  const values: FileRows["values"] = []
  const rows: number[] = []

  lines.forEach((cells, index) => {
    if (cells.every((cell) => plain(cell) === "")) return
    const row: Record<string, unknown> = {}
    columns.forEach((column, position) => {
      const cell = cells[position]
      if (!column || cell == null || plain(cell) === "") return
      row[column.field] = readCell(column, cell)
    })
    values.push(row)
    rows.push(index + 2)
  })

  return {
    values,
    rows,
    missingHeaders: known
      .filter((column) => column.required && !columns.includes(column))
      .map(({ header }) => header),
    ignoredHeaders: headers
      .filter((header, index) => plain(header) !== "" && !columns[index])
      .map(String),
  }
}

/** Turns the first sheet into the people that the server expects. */
export function readPeople(
  sheet: SheetData,
  known: ImportColumn[] = importColumns
) {
  const { values, ...file } = readRows(sheet, known)
  const people = values.map((row) => {
    const person: Record<string, unknown> = {}
    const custom: Record<string, unknown> = {}
    for (const [field, value] of Object.entries(row)) {
      if (field.startsWith(customPrefix)) {
        custom[field.slice(customPrefix.length)] = value
      } else person[field] = value
    }
    if (Object.keys(custom).length > 0) person.custom = custom
    return person
  })
  return { ...file, people }
}

/** Takes "NZ-0007" and "7". */
export function readCode(text: string): number | string {
  const digits = text.toUpperCase().startsWith(employeeCodePrefix)
    ? text.slice(employeeCodePrefix.length)
    : text
  return parseEmployeeNumber(digits) ?? text
}

/** What can't be read is sent as it is, and the server names the problem. */
function readCell({ kind, choices }: ImportColumn, cell: unknown): unknown {
  const text = String(cell).trim()
  switch (kind) {
    case "code":
      return readCode(text)
    case "tel":
      // Excel drops the first 0 when it takes a mobile for a number.
      return typeof cell === "number" && /^1\d{9}$/.test(text)
        ? `0${text}`
        : text
    case "date":
      return cell instanceof Date
        ? cell.toISOString().slice(0, 10)
        : readDate(text)
    case "choice":
      return choices?.[plain(text)] ?? text
    case "amount": {
      // Such as "85,000".
      const amount = Number(text.replaceAll(",", ""))
      return Number.isNaN(amount) ? text : amount
    }
    case "text":
      return text
  }
}

/** Dates are written with the day first in Bangladesh. */
function readDate(text: string): string {
  const parts = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text)
  if (!parts) return text
  const [, day, month, year] = parts
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`
}

const problemWords: Record<ImportProblem["code"], string> = {
  invalid: "is missing or not valid",
  taken: "is already used by someone else",
  repeated: "is in the file twice",
  unknown: "is not in the file or the employee list",
  own: "can't be your own",
}

/** Such as "Row 5: Joining date is missing or not valid. A date, such as …" */
export function describeProblem(
  problem: ImportProblem,
  rows: number[],
  known: ImportColumn[] = importColumns,
  /** Where other words fit better. */
  words: Partial<typeof problemWords> = {}
) {
  const column = known.find(({ field }) => field === problem.field)
  const code = words[problem.code] ?? problemWords[problem.code]
  const sentence = `Row ${rows[problem.row]}: ${column?.header ?? "This row"} ${code}.`
  return problem.code === "invalid" && column?.help
    ? `${sentence} ${column.help}.`
    : sentence
}
