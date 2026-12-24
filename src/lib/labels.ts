import type { OfficialIdField } from "../../shared/official-ids"
import type { EmploymentType } from "../../shared/employment"

export const employmentTypeLabels: Record<EmploymentType, string> = {
  permanent: "Permanent",
  contract: "Contract",
  part_time: "Part-time",
  intern: "Intern",
}

export const officialIdLabels: Record<OfficialIdField, string> = {
  nid: "NID number",
  passport: "Passport number",
  tin: "TIN",
}
