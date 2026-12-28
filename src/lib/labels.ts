import type { NewsArea } from "../../shared/notifications"
import type { RequestSummary } from "../../shared/requests"
import type { CustomFieldKind } from "../../shared/custom-fields"
import type { LeaveEntryKind } from "../../shared/leave"
import type { HalfDay } from "../../shared/leave-days"
import type { LeaveGrant } from "../../shared/leave-settings"
import type { Role } from "../../shared/access"
import type { RecordDetail } from "../../shared/home"
import type { OfficialIdField } from "../../shared/official-ids"
import type { EmploymentType } from "../../shared/employment"

export {
  correctionLabels,
  documentKindLabels,
  officeKindLabels,
  suggestSectionLabels,
} from "../../shared/words"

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

export const recordDetailLabels: Record<RecordDetail, string> = {
  emergencyContact: "Emergency contact",
  dateOfBirth: "Date of birth",
  presentAddress: "Present address",
  nid: "NID number",
  consent: "Consent",
}

export const roleLabels: Record<Role, string> = {
  hr: "HR",
  it: "IT",
  admin: "Admin",
}

export const customFieldKindLabels: Record<CustomFieldKind, string> = {
  text: "Text",
  date: "Date",
  choice: "List to choose from",
}

export const backgroundLabels = {
  education: "Education",
  employers: "Past employers",
}

export const leaveGrantLabels: Record<LeaveGrant, string> = {
  yearly: "A fixed number each year",
  earned: "Earned by days worked",
  none: "No balance, HR decides each time",
}

export const leaveEntryLabels: Record<LeaveEntryKind, string> = {
  granted: "Days added",
  corrected: "Corrected by HR",
  used: "Leave taken",
  returned: "Leave cancelled",
}

export const halfDayLabels: Record<HalfDay, string> = {
  morning: "Morning only",
  afternoon: "Afternoon only",
}

export const requestKindLabels: Record<RequestSummary["kind"], string> = {
  leave: "Leave",
  attendance_correction: "Attendance",
  office: "Office",
  profile_change: "Change of details",
}

export const newsAreaLabels: Record<NewsArea, string> = {
  logins: "Logins and security",
  requests: "Leave and attendance",
  records: "Employee records",
  notices: "Notices",
  office: "Office and equipment",
  tasks: "Tasks and projects",
  memos: "Memos",
  system: "Reminders and warnings",
}
