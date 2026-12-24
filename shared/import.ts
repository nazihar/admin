import { z } from "zod"

import { employmentTypes } from "./employment"
import { optionalText, personal, personalContact, phone } from "./profile"

const listName = z.string().trim().min(1).max(100)

/** One person from HR's Excel file. Names of lists instead of their IDs. */
export const importedPerson = z.strictObject({
  number: z.int().min(1).max(999_999_999),
  fullName: z.string().trim().min(1).max(200),
  nameBangla: optionalText(200).default(null),
  companyEmail: z.email().max(254),
  joiningDate: z.iso.date(),
  department: listName,
  designation: listName,
  location: listName.nullable().default(null),
  employmentType: z.enum(employmentTypes),
  // People who already left are added by hand, because they need more dates.
  status: z.enum(["probation", "confirmed", "notice"]),
  managerNumber: z.int().min(1).max(999_999_999).nullable().default(null),
  ...personalContact.partial().shape,
  primaryMobile: phone,
  ...personal.partial().shape,
})
export type ImportedPerson = z.output<typeof importedPerson>
