import {
  employeeCodePrefix,
  formatEmployeeCode,
  parseEmployeeNumber,
} from "../../shared/employee-code"
import type { EditablePart } from "../../shared/editing"
import type { EmployeeRecord } from "../../shared/employees"

export type RecordField = {
  name: string
  label: string
  kind: "text" | "email" | "tel" | "date" | "days" | "choice" | "code"
  placeholder?: string
  required?: boolean
  choices?: string[]
  /** What to say if the server refuses the value. */
  problem: string
}

const optional = (
  name: string,
  label: string,
  kind: RecordField["kind"],
  placeholder: string,
  problem = "Check this value."
): RecordField => ({ name, label, kind, placeholder, problem })

const phoneProblem = "Enter a phone number, such as 01000 000000."
const emailProblem = "Enter a full email address."
const dateField = (name: string, label: string): RecordField => ({
  name,
  label,
  kind: "date",
  problem: "Enter a date.",
})

/** The forms for editing a record, one for each part that HR can change. */
export const recordForms: Record<
  EditablePart,
  { title: string; fields: RecordField[] }
> = {
  work: {
    title: "Work details",
    fields: [
      {
        name: "number",
        label: "Employee ID",
        kind: "code",
        placeholder: "0009",
        required: true,
        problem: "This number is already used, or it isn't a number.",
      },
      {
        name: "fullName",
        label: "Full name",
        kind: "text",
        placeholder: "As written on the NID",
        required: true,
        problem: "Enter the person's name.",
      },
      optional("nameBangla", "Name in Bangla", "text", "বাংলায় নাম"),
      {
        name: "companyEmail",
        label: "Company email",
        kind: "email",
        placeholder: "name@company.com",
        required: true,
        problem: "Someone else has this email, or it isn't complete.",
      },
      optional("workPhone", "Work phone", "tel", "01XXX XXXXXX", phoneProblem),
      {
        ...dateField("joiningDate", "Joining date"),
        required: true,
        problem: "This is after a later job or status change.",
      },
    ],
  },
  personalContact: {
    title: "Personal contact",
    fields: [
      {
        name: "primaryMobile",
        label: "Primary mobile",
        kind: "tel",
        placeholder: "01XXX XXXXXX",
        required: true,
        problem: phoneProblem,
      },
      optional(
        "secondMobile",
        "Second mobile",
        "tel",
        "01XXX XXXXXX",
        phoneProblem
      ),
      optional(
        "personalEmail",
        "Personal email",
        "email",
        "name@example.com",
        emailProblem
      ),
      optional(
        "presentAddress",
        "Present address",
        "text",
        "House, road, area, city"
      ),
      optional(
        "permanentAddress",
        "Permanent address",
        "text",
        "Village or road, upazila, district"
      ),
    ],
  },
  personal: {
    title: "Personal details",
    fields: [
      dateField("dateOfBirth", "Date of birth"),
      {
        ...optional("gender", "Gender", "choice", "Choose a gender"),
        choices: ["Female", "Male", "Other"],
      },
      {
        ...optional(
          "maritalStatus",
          "Marital status",
          "choice",
          "Choose a status"
        ),
        choices: ["Single", "Married", "Divorced", "Widowed"],
      },
      optional("spouseName", "Spouse's name", "text", "Full name"),
      optional("fatherName", "Father's name", "text", "Full name"),
      optional("motherName", "Mother's name", "text", "Full name"),
      {
        ...optional(
          "bloodGroup",
          "Blood group",
          "choice",
          "Choose a blood group"
        ),
        choices: ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"],
      },
      optional("religion", "Religion", "text", "Such as Islam or Hinduism"),
    ],
  },
  employmentDates: {
    title: "Employment dates",
    fields: [
      dateField("probationEnd", "Probation ends"),
      dateField("confirmationDate", "Confirmation date"),
      dateField("contractEnd", "Contract ends"),
      optional(
        "noticePeriodDays",
        "Notice period in days",
        "days",
        "Such as 60",
        "Enter a number from 0 to 365."
      ),
    ],
  },
}

/** What the form shows at the start. */
export function startingValues(
  record: EmployeeRecord,
  part: EditablePart
): Record<string, string> {
  const { code, ...identity } = record.identity
  const values =
    part === "work"
      ? {
          ...identity,
          ...record.workContact,
          number: code.slice(employeeCodePrefix.length),
          joiningDate: record.job.joiningDate,
        }
      : (record[part] ?? {})
  return Object.fromEntries(
    recordForms[part].fields.map(({ name }) => {
      const value = (values as Record<string, unknown>)[name]
      return [name, value == null ? "" : String(value)]
    })
  )
}

/** Only what was changed, so nobody overwrites a field they didn't touch. */
export function changedValues(
  fields: RecordField[],
  before: Record<string, string>,
  after: Record<string, string>
): Record<string, string | number | null> {
  return Object.fromEntries(
    fields
      .filter(({ name }) => after[name].trim() !== before[name])
      .map(({ name, kind }) => [name, toValue(kind, after[name].trim())])
      .filter(
        ([name, value]) =>
          name !== "number" ||
          typeof value !== "number" ||
          formatEmployeeCode(value) !== employeeCodePrefix + before.number
      )
  ) as Record<string, string | number | null>
}

function toValue(kind: RecordField["kind"], text: string) {
  // The server refuses 0 as a number, and then the form marks the field.
  if (kind === "code") return parseEmployeeNumber(text) ?? 0
  if (text === "") return null
  return kind === "days" ? Number(text) : text
}
