import { z } from "zod"

import type { Section } from "./access"
import { employmentStatuses, employmentTypes } from "./employment"
import { optionalText, personal, personalContact, phone } from "./profile"

// What HR may change on a record, and what counts as a valid value. Each part
// is one form on the screens. Only the changed fields are sent.

const work = z.strictObject({
  number: z.int().min(1).max(999_999_999),
  fullName: z.string().trim().min(1).max(200),
  nameBangla: optionalText(200),
  companyEmail: z.email().max(254),
  workPhone: phone.nullable(),
  joiningDate: z.iso.date(),
})

const employmentDates = z.strictObject({
  probationEnd: z.iso.date().nullable(),
  confirmationDate: z.iso.date().nullable(),
  contractEnd: z.iso.date().nullable(),
  noticePeriodDays: z.int().min(0).max(365).nullable(),
})

export const editableParts = {
  work: work.partial(),
  personalContact: personalContact.partial(),
  personal: personal.partial(),
  employmentDates: employmentDates.partial(),
}
export type EditablePart = keyof typeof editableParts

/** The sections of the access table that each part touches. */
export const sectionsOfPart: Record<EditablePart, readonly Section[]> = {
  work: ["identity", "workContact", "job"],
  personalContact: ["personalContact"],
  personal: ["personal"],
  employmentDates: ["employmentDates"],
}

/** The whole list is replaced. The first person is the one to call first. */
export const emergencyContactList = z
  .array(
    z.strictObject({
      name: z.string().trim().min(1).max(200),
      relationship: z.string().trim().min(1).max(100),
      phone,
    })
  )
  .max(2)
export type EmergencyContact = z.input<typeof emergencyContactList>[number]

export const jobChange = z.strictObject({
  effectiveFrom: z.iso.date(),
  departmentId: z.uuid(),
  designationId: z.uuid(),
  employmentType: z.enum(employmentTypes),
  managerId: z.uuid().nullable(),
  locationId: z.uuid().nullable(),
})
export type JobChange = z.input<typeof jobChange>

export const statusChange = z
  .strictObject({
    effectiveFrom: z.iso.date(),
    status: z.enum(employmentStatuses),
    leavingReason: optionalText(500).default(null),
  })
  .refine(
    ({ status, leavingReason }) => status === "left" || leavingReason === null,
    { path: ["leavingReason"] }
  )
export type StatusChange = z.input<typeof statusChange>
