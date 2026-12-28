import type { AttendanceSetup } from "./attendance-settings"
import { z } from "zod"

import type { Relation, Role } from "./access"
import type { Background, Consent, HrNote } from "./background"
import type { CustomAnswer } from "./custom-fields"
import {
  employmentTypes,
  type EmploymentStatus,
  type EmploymentType,
} from "./employment"
import type { EmployeeDocument } from "./documents"
import type { HeldEquipment } from "./equipment"
import type { LetterSummary } from "./letters"
import type { Lists } from "./lists"
import type { OfficialIdField } from "./official-ids"
import { optionalText, phone } from "./profile"

/** The short form HR fills in. Everything else can be added to the record later. */
export const newEmployee = z.strictObject({
  number: z.int().min(1).max(999_999_999),
  fullName: z.string().trim().min(1).max(200),
  nameBangla: optionalText(200).default(null),
  companyEmail: z.email().max(254),
  primaryMobile: phone,
  joiningDate: z.iso.date(),
  departmentId: z.uuid(),
  designationId: z.uuid(),
  employmentType: z.enum(employmentTypes),
  status: z.enum(["probation", "confirmed"]),
  managerId: z.uuid().nullable().default(null),
  locationId: z.uuid().nullable().default(null),
  /** Lets them sign in with their company email, as an ordinary employee. */
  giveLogin: z.boolean().default(false),
})
export type NewEmployee = z.input<typeof newEmployee>

// What the server answers. A missing field or section is one this person may
// not see, which is different from null: visible, but not filled in.

export type Me = {
  /** Empty for an admin who is not an employee. */
  employee: { code: string; fullName: string } | null
  email: string
  roles: readonly Role[]
  /** Whether anyone reports to them now. */
  isManager: boolean
  /** IT, or HR while nobody is in IT. */
  handlesOffice: boolean
  /** Whether they have started a memo before. */
  writesMemos: boolean
}

export type EmployeeSummary = {
  id: string
  code: string
  fullName: string
  companyEmail: string
  workPhone: string | null
  department: string | null
  designation: string | null
  location: string | null
  status?: EmploymentStatus
}

export type PersonLink = { code: string; fullName: string }

export type JobEntry = {
  effectiveFrom: string
  department: string
  designation: string
  employmentType?: EmploymentType
  location: string | null
  manager: PersonLink | null
}

export type StatusEntry = {
  effectiveFrom: string
  status: EmploymentStatus
  leavingReason?: string | null
}

export type EmployeeRecord = {
  id: string
  relation: Relation
  identity: { code: string; fullName: string; nameBangla: string | null }
  workContact: { companyEmail: string; workPhone: string | null }
  job: {
    joiningDate: string
    current: JobEntry | null
    /** Newest first. Colleagues don't get this. */
    history?: JobEntry[]
  }
  employmentDates?: {
    current: StatusEntry | null
    history: StatusEntry[]
    probationEnd: string | null
    confirmationDate: string | null
    contractEnd: string | null
    noticePeriodDays: number | null
  }
  personalContact?: {
    primaryMobile: string
    secondMobile: string | null
    personalEmail: string | null
    presentAddress: string | null
    permanentAddress: string | null
  }
  emergencyContacts?: { name: string; relationship: string; phone: string }[]
  personal?: {
    dateOfBirth: string | null
    gender: string | null
    maritalStatus: string | null
    spouseName: string | null
    fatherName: string | null
    motherName: string | null
    bloodGroup: string | null
    religion: string | null
  }
  /** Which numbers are saved. Seeing one is a separate, logged request. */
  officialIds?: Record<OfficialIdField, boolean>
  background?: Background
  /** Newest first, like the notes. */
  consents?: Consent[]
  /** Newest first. Opening one is a separate, logged request. */
  documents?: EmployeeDocument[]
  hrNotes?: HrNote[]
  /** Only HR gets these, newest first. */
  letters?: LetterSummary[]
  /** Only HR gets this, like the notes. */
  attendanceSetup?: AttendanceSetup
  /** Only for HR, while nothing happened to this person yet. */
  canDelete?: boolean
  /** What this person has from the company now. */
  equipment?: HeldEquipment[]
  /** HR's own fields. The employee gets only the ones opened to them. */
  customFields?: CustomAnswer[]
}

export type NewEmployeeOptions = Lists & { nextNumber: number }
