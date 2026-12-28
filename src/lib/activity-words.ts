import {
  type ActivityAction,
  type ActivityEntry,
  type ActivityKind,
} from "../../shared/activity"
import {
  backgroundLabels,
  documentKindLabels,
  officialIdLabels,
  roleLabels,
  suggestSectionLabels,
} from "./labels"
import { recordForms } from "./record-fields"

export const activityKindLabels: Record<ActivityKind, string> = {
  looked: "Views and exports",
  records: "Records",
  requests: "Requests",
  logins: "Logins and roles",
  settings: "Settings",
}

const actionWords: Record<ActivityAction, string> = {
  "employee.viewed": "Opened private details",
  "official_id.revealed": "Showed an ID number",
  "employees.exported": "Exported employees to Excel",
  "attendance.reported": "Opened the attendance report",
  "request.viewed": "Opened a request",
  "employee.added": "Added the employee",
  "employee.edited": "Changed the record",
  "job.changed": "Saved a job change",
  "job.change_cancelled": "Cancelled a planned job change",
  "status.changed": "Saved a status change",
  "status.change_cancelled": "Cancelled a planned status change",
  "consent.added": "Added a consent",
  "consent.withdrawn": "Withdrew a consent",
  "hr_note.added": "Added an HR note",
  "leave.corrected": "Corrected a leave balance",
  "attendance.setup_changed": "Changed the shift or device number",
  "punches.imported": "Imported punches from the attendance device",
  "device.address_changed": "Made a new address for the attendance device",
  "project.started": "Started the tasks for joining or leaving",
  "project.moved": "Changed the date of joining or leaving",
  "project.closed": "Closed the tasks for joining or leaving",
  "project.reopened": "Opened the tasks for joining or leaving again",
  "checklist.started": "Started a checklist",
  "checklist.moved": "Changed the date of a checklist",
  "checklist.cancelled": "Cancelled a checklist",
  "task.added": "Added a task to a checklist",
  "task.changed": "Changed a task on a checklist",
  "task.removed": "Removed a task from a checklist",
  "task.done": "Finished a task on a checklist",
  "task.reopened": "Opened a finished task again",
  "letter.viewed": "Opened a letter",
  "file.opened": "Opened a file",
  "file.added": "Added a file",
  "file.removed": "Removed a file",
  "document.opened": "Opened a document",
  "document.added": "Added a document",
  "document.accepted": "Accepted a document",
  "document.removed": "Removed a document",
  "letter.added": "Wrote a letter",
  "letter.removed": "Removed a letter",
  "equipment.added": "Added equipment",
  "equipment.changed": "Changed equipment",
  "equipment.given": "Gave equipment to someone",
  "equipment.returned": "Took equipment back",
  "equipment.lost": "Marked equipment as lost",
  "repair.added": "Added a repair of equipment",
  "repair.changed": "Changed a repair of equipment",
  "signature.saved": "Saved their signature",
  "signature.removed": "Removed their signature",
  "notice.added": "Wrote a notice",
  "notice.changed": "Changed a notice",
  "notifications.changed": "Changed the notification settings",
  "notice.removed": "Removed a notice",
  "employee.deleted": "Deleted a record that was added by mistake",
  "request.sent": "Sent a request",
  "request.entered": "Entered leave or attendance for someone",
  "request.withdrawn": "Withdrew a request",
  "leave.cancelled": "Cancelled approved leave",
  "leave.shortened": "Shortened approved leave",
  "request.manager_approved": "Approved a request as the manager",
  "request.approved": "Approved a request",
  "request.refused": "Refused a request",
  "office_request.started": "Started on a request",
  "office_request.done": "Finished a request",
  "office_request.reopened": "Opened a finished request again",
  "user.invited": "Gave a login",
  "user.password_set": "Set their password",
  "user.sign_in_blocked": "Login paused after too many wrong tries",
  "user.disabled": "Switched off the login",
  "user.enabled": "Switched on the login",
  "user.roles_changed": "Changed the roles",
  "user.email_changed": "Changed the login email",
  "list.added": "Added to a list",
  "list.changed": "Changed a list",
  "custom_field.added": "Added a custom field",
  "custom_field.changed": "Changed a custom field",
  "leave_type.added": "Added a leave type",
  "leave_type.changed": "Changed a leave type",
  "holiday.added": "Added a holiday",
  "holiday.removed": "Removed a holiday",
  "working_week.changed": "Changed the working week",
  "shift.added": "Added a shift",
  "shift.changed": "Changed a shift",
  "attendance_settings.changed": "Changed the attendance settings",
  "letter_template.added": "Added a letter template",
  "letter_template.changed": "Changed a letter template",
  "memo_template.added": "Added a memo template",
  "memo_template.changed": "Changed a memo template",
  "memo_template.removed": "Removed a memo template",
  "template.added": "Added a template",
  "template.changed": "Changed a template",
  "template.removed": "Removed a template",
  "usual_task.added": "Added a usual task for joining or leaving",
  "usual_task.changed": "Changed a usual task for joining or leaving",
}

const names: Record<string, string> = {
  ...Object.fromEntries(
    Object.values(recordForms).flatMap(({ fields }) =>
      fields.map(({ name, label }) => [name, label])
    )
  ),
  ...officialIdLabels,
  ...roleLabels,
  work: "Work details",
  photo: "Photo",
  left: "People who have left",
  ...suggestSectionLabels,
  ...backgroundLabels,
  customFields: "More details",
  leave: "Leave",
  deviceNumber: "Device number",
  deviceUse: "Use of the attendance device",
  shift: "Shift",
  joining: "Joining",
  leaving: "Leaving",
  emergencyContacts: "Emergency contacts",
  departments: "Departments",
  designations: "Designations",
  locations: "Locations",
  equipmentTypes: "Equipment types",
  office: "Office request",
  equipment: "Equipment",
  notice: "Notice",
}

/** Such as "Changed the record: Full name, Work phone". */
export function describeActivity({
  action,
  about,
}: Pick<ActivityEntry, "action" | "about">): string {
  const words = actionWords[action]
  // "nid" is a copy of the card here, and the number itself elsewhere.
  const known: Record<string, string> = action.startsWith("document.")
    ? documentKindLabels
    : names
  if (about.length > 0) {
    return `${words}: ${about.map((name) => known[name] ?? name).join(", ")}`
  }
  return action === "user.roles_changed" ? `${words}: None` : words
}
