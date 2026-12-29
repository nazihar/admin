import type { UserName } from "./users"
import type { PersonLink } from "./employees"

/** The groups that the activity log can be filtered by. */
export const activityKinds = [
  "looked",
  "records",
  "requests",
  "logins",
  "settings",
] as const
export type ActivityKind = (typeof activityKinds)[number]

export const activityActions = {
  "employee.viewed": "looked",
  "official_id.revealed": "looked",
  "request.viewed": "looked",
  "letter.viewed": "looked",
  "document.opened": "looked",
  "file.opened": "looked",
  "employees.exported": "looked",
  "attendance.reported": "looked",
  "leave.exported": "looked",
  "equipment.exported": "looked",
  "requests.exported": "looked",
  "office_requests.exported": "looked",
  "employee.added": "records",
  "employee.deleted": "records",
  "employee.edited": "records",
  "job.changed": "records",
  "job.change_cancelled": "records",
  "status.changed": "records",
  "status.change_cancelled": "records",
  "consent.added": "records",
  "consent.withdrawn": "records",
  "hr_note.added": "records",
  "leave.corrected": "records",
  "attendance.setup_changed": "records",
  "punches.imported": "records",
  "device.address_changed": "settings",
  "project.started": "records",
  "project.moved": "records",
  "project.closed": "records",
  "project.reopened": "records",
  "checklist.started": "records",
  "checklist.moved": "records",
  "checklist.cancelled": "records",
  "task.added": "records",
  "task.changed": "records",
  "task.removed": "records",
  "task.done": "records",
  "task.reopened": "records",
  "letter.added": "records",
  "file.added": "records",
  "file.removed": "records",
  "document.added": "records",
  "document.accepted": "records",
  "document.removed": "records",
  "letter.removed": "records",
  "equipment.added": "records",
  "equipment.changed": "records",
  "equipment.given": "records",
  "equipment.returned": "records",
  "equipment.lost": "records",
  "repair.added": "records",
  "repair.changed": "records",
  "signature.saved": "records",
  "signature.removed": "records",
  "notice.added": "records",
  "notice.changed": "records",
  "notice.removed": "records",
  "request.sent": "requests",
  "request.entered": "requests",
  "request.withdrawn": "requests",
  "leave.cancelled": "requests",
  "leave.shortened": "requests",
  "request.manager_approved": "requests",
  "request.approved": "requests",
  "request.refused": "requests",
  "office_request.started": "requests",
  "office_request.done": "requests",
  "office_request.reopened": "requests",
  "user.invited": "logins",
  "user.disabled": "logins",
  "user.enabled": "logins",
  "user.roles_changed": "logins",
  "user.email_changed": "logins",
  "user.password_set": "logins",
  "user.signed_in": "logins",
  "user.sign_in_blocked": "logins",
  "list.added": "settings",
  "list.changed": "settings",
  "custom_field.added": "settings",
  "custom_field.changed": "settings",
  "leave_type.added": "settings",
  "leave_type.changed": "settings",
  "holiday.added": "settings",
  "holiday.removed": "settings",
  "working_week.changed": "settings",
  "shift.added": "settings",
  "shift.changed": "settings",
  "notifications.changed": "settings",
  "attendance_settings.changed": "settings",
  "letter_template.added": "settings",
  "letter_template.changed": "settings",
  "memo_template.added": "settings",
  "memo_template.changed": "settings",
  "memo_template.removed": "settings",
  "template.added": "settings",
  "template.changed": "settings",
  "template.removed": "settings",
  "usual_task.added": "settings",
  "usual_task.changed": "settings",
} as const satisfies Record<string, ActivityKind>
export type ActivityAction = keyof typeof activityActions

export type ActivityEntry = {
  id: number
  at: string
  /** Empty for work the system did by itself. */
  actor: UserName | null
  action: ActivityAction
  /** Whose record or login it was. */
  employee: PersonLink | null
  /** Names of the fields, sections or roles involved, never their values. */
  about: string[]
}

export type ActivityPage = {
  entries: ActivityEntry[]
  /** Ask for entries before this one to go further back. */
  before: number | null
}
