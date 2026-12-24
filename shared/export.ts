import type { EmploymentStatus, EmploymentType } from "./employment"

/** Work details are always there. HR chooses each of these, and none is on at first. */
export const exportExtras = [
  "left",
  "personalContact",
  "emergencyContacts",
  "personal",
  "religion",
  "customFields",
] as const
export type ExportExtra = (typeof exportExtras)[number]

/** One person. Parts that were not asked for are missing. */
export type ExportedPerson = {
  work: {
    code: string
    fullName: string
    nameBangla: string | null
    companyEmail: string
    workPhone: string | null
    joiningDate: string
    department: string | null
    designation: string | null
    location: string | null
    employmentType: EmploymentType | null
    status: EmploymentStatus | null
    managerCode: string | null
    managerName: string | null
  }
  personalContact?: Record<string, string | null> | null
  personal?: Record<string, string | null> | null
  religion?: string | null
  /** The same fields in the same order for everyone. */
  customFields?: { name: string; value: string | null }[]
  emergencyContacts?: { name: string; relationship: string; phone: string }[]
}
