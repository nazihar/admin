import { sql } from "drizzle-orm"
import {
  bigint,
  boolean,
  check,
  customType,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core"

import { documentKinds } from "../shared/documents"
import type { FileType } from "../shared/files"
import {
  memoEventKinds,
  memoKinds,
  memoStatuses,
  type MemoMarkShape,
} from "../shared/memos"
import type { EmailWay, NewsKind, NewsStatus } from "../shared/notifications"

// One table per section of the employee record, so a query for a public section
// can never return a private one by accident.

const bytea = customType<{ data: Uint8Array }>({ dataType: () => "bytea" })

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()

export const roleEnum = pgEnum("role", ["hr", "admin", "it"])
export const employmentTypeEnum = pgEnum("employment_type", [
  "permanent",
  "contract",
  "part_time",
  "intern",
])
export const employmentStatusEnum = pgEnum("employment_status", [
  "probation",
  "confirmed",
  "notice",
  "left",
])

export const requestKindEnum = pgEnum("request_kind", [
  "profile_change",
  "leave",
  "attendance_correction",
])
export const requestStatusEnum = pgEnum("request_status", [
  "pending",
  "approved",
  "refused",
  "withdrawn",
  "cancelled",
])

// Lists HR can change in settings. Entries are switched off, never deleted.

export const departments = pgTable(
  "departments",
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    active: boolean().notNull().default(true),
  },
  (table) => [uniqueIndex("departments_name_key").on(sql`lower(${table.name})`)]
)

export const designations = pgTable(
  "designations",
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    active: boolean().notNull().default(true),
  },
  (table) => [
    uniqueIndex("designations_name_key").on(sql`lower(${table.name})`),
  ]
)

export const locations = pgTable(
  "locations",
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    active: boolean().notNull().default(true),
  },
  (table) => [uniqueIndex("locations_name_key").on(sql`lower(${table.name})`)]
)

export const equipmentTypes = pgTable(
  "equipment_types",
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    active: boolean().notNull().default(true),
  },
  (table) => [
    uniqueIndex("equipment_types_name_key").on(sql`lower(${table.name})`),
  ]
)

// Identity and work contact

export const employees = pgTable(
  "employees",
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Chosen by HR. People who leave keep their row, so it is never reused. */
    number: integer().notNull().unique(),
    /** NZ-0001. Numbers after 9999 simply get longer. */
    code: text()
      .notNull()
      .unique()
      .generatedAlwaysAs(
        sql`'NZ-' || lpad(number::text, greatest(4, length(number::text)), '0')`
      ),
    fullName: text("full_name").notNull(),
    nameBangla: text("name_bangla"),
    photoKey: text("photo_key"),
    companyEmail: text("company_email").notNull(),
    workPhone: text("work_phone"),
    joiningDate: date("joining_date").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check(
      "employees_number_range",
      sql`${table.number} between 1 and 999999999`
    ),
    uniqueIndex("employees_company_email_key").on(
      sql`lower(${table.companyEmail})`
    ),
  ]
)

const employeeId = () =>
  uuid("employee_id")
    .notNull()
    .references(() => employees.id)

export const personalContacts = pgTable("personal_contacts", {
  employeeId: employeeId().primaryKey(),
  primaryMobile: text("primary_mobile").notNull(),
  secondMobile: text("second_mobile"),
  personalEmail: text("personal_email"),
  presentAddress: text("present_address"),
  permanentAddress: text("permanent_address"),
  updatedAt: updatedAt(),
})

export const emergencyContacts = pgTable(
  "emergency_contacts",
  {
    employeeId: employeeId(),
    position: smallint().notNull(),
    name: text().notNull(),
    relationship: text().notNull(),
    phone: text().notNull(),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({ columns: [table.employeeId, table.position] }),
    check("emergency_contacts_position", sql`${table.position} in (1, 2)`),
  ]
)

// Dated history: a change adds a row and leaves the old one in place.

/**
 * What is known about each stored file. The file itself is encrypted and kept
 * elsewhere, see worker/file-store.ts. Each feature has a table of its own that
 * says what its files belong to.
 */
export const files = pgTable(
  "files",
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    type: text().$type<FileType>().notNull(),
    /** In bytes, before it was encrypted. */
    size: integer().notNull(),
    /** SHA-256 of the file, before it was encrypted. */
    fingerprint: text().notNull(),
    /** The file's own key, which is encrypted itself. */
    keyEncrypted: bytea("key_encrypted").notNull(),
    addedBy: uuid("added_by")
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
    /** Empty until the upload is finished. */
    storedAt: timestamp("stored_at", { withTimezone: true }),
    /** It is kept for some more days. See db/clean-files.ts. */
    removedAt: timestamp("removed_at", { withTimezone: true }),
  },
  (table) => [
    index("files_to_clean_idx")
      .on(table.createdAt)
      .where(sql`${table.storedAt} is null or ${table.removedAt} is not null`),
  ]
)

export const documentKindEnum = pgEnum("document_kind", documentKinds)

export const employeeDocuments = pgTable(
  "employee_documents",
  {
    fileId: uuid("file_id")
      .primaryKey()
      .references(() => files.id, { onDelete: "cascade" }),
    employeeId: employeeId(),
    kind: documentKindEnum().notNull(),
    /** Empty while something that the person sent waits for HR. */
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  },
  (table) => [index("employee_documents_employee_idx").on(table.employeeId)]
)

/** Small pictures, made in the browser. A new photo gets a new id. */
export const employeePhotos = pgTable("employee_photos", {
  employeeId: employeeId().primaryKey(),
  id: uuid().notNull().unique().defaultRandom(),
  photo: bytea().notNull(),
  createdAt: createdAt(),
})

export const jobHistory = pgTable(
  "job_history",
  {
    id: uuid().primaryKey().defaultRandom(),
    employeeId: employeeId(),
    effectiveFrom: date("effective_from").notNull(),
    departmentId: uuid("department_id")
      .notNull()
      .references(() => departments.id),
    designationId: uuid("designation_id")
      .notNull()
      .references(() => designations.id),
    employmentType: employmentTypeEnum("employment_type").notNull(),
    managerId: uuid("manager_id").references(() => employees.id),
    locationId: uuid("location_id").references(() => locations.id),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("job_history_employee_date_key").on(
      table.employeeId,
      table.effectiveFrom
    ),
    index("job_history_manager_idx").on(table.managerId),
    check(
      "job_history_not_own_manager",
      sql`${table.managerId} <> ${table.employeeId}`
    ),
  ]
)

export const statusHistory = pgTable(
  "status_history",
  {
    id: uuid().primaryKey().defaultRandom(),
    employeeId: employeeId(),
    effectiveFrom: date("effective_from").notNull(),
    status: employmentStatusEnum().notNull(),
    /** Only HR may read this. */
    leavingReason: text("leaving_reason"),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("status_history_employee_date_key").on(
      table.employeeId,
      table.effectiveFrom
    ),
    check(
      "status_history_reason_when_left",
      sql`${table.leavingReason} is null or ${table.status} = 'left'`
    ),
  ]
)

export const employmentTerms = pgTable("employment_terms", {
  employeeId: employeeId().primaryKey(),
  probationEnd: date("probation_end"),
  confirmationDate: date("confirmation_date"),
  contractEnd: date("contract_end"),
  noticePeriodDays: smallint("notice_period_days"),
  updatedAt: updatedAt(),
})

// Private sections

export const personalDetails = pgTable("personal_details", {
  employeeId: employeeId().primaryKey(),
  dateOfBirth: date("date_of_birth"),
  gender: text(),
  maritalStatus: text("marital_status"),
  spouseName: text("spouse_name"),
  fatherName: text("father_name"),
  motherName: text("mother_name"),
  bloodGroup: text("blood_group"),
  religion: text(),
  updatedAt: updatedAt(),
})

/** The server encrypts these before they reach the database. */
export const officialIds = pgTable("official_ids", {
  employeeId: employeeId().primaryKey(),
  nidEncrypted: bytea("nid_encrypted"),
  passportEncrypted: bytea("passport_encrypted"),
  tinEncrypted: bytea("tin_encrypted"),
  updatedAt: updatedAt(),
})

export const educationRecords = pgTable(
  "education_records",
  {
    id: uuid().primaryKey().defaultRandom(),
    employeeId: employeeId(),
    qualification: text().notNull(),
    institution: text().notNull(),
    year: smallint(),
  },
  (table) => [index("education_records_employee_idx").on(table.employeeId)]
)

export const previousEmployers = pgTable(
  "previous_employers",
  {
    id: uuid().primaryKey().defaultRandom(),
    employeeId: employeeId(),
    company: text().notNull(),
    designation: text(),
    startedOn: date("started_on"),
    endedOn: date("ended_on"),
  },
  (table) => [index("previous_employers_employee_idx").on(table.employeeId)]
)

export const consents = pgTable(
  "consents",
  {
    id: uuid().primaryKey().defaultRandom(),
    employeeId: employeeId(),
    givenOn: date("given_on").notNull(),
    wording: text().notNull(),
    withdrawnOn: date("withdrawn_on"),
    createdAt: createdAt(),
  },
  (table) => [index("consents_employee_idx").on(table.employeeId)]
)

export const hrNotes = pgTable(
  "hr_notes",
  {
    id: uuid().primaryKey().defaultRandom(),
    employeeId: employeeId(),
    authorId: uuid("author_id")
      .notNull()
      .references((): AnyPgColumn => users.id),
    note: text().notNull(),
    createdAt: createdAt(),
  },
  (table) => [index("hr_notes_employee_idx").on(table.employeeId)]
)

// Details that HR adds without a developer. A field is switched off, never
// deleted, and its kind stays the same, so saved answers keep their meaning.

export const customFieldKindEnum = pgEnum("custom_field_kind", [
  "text",
  "date",
  "choice",
])

export const customFields = pgTable(
  "custom_fields",
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    kind: customFieldKindEnum().notNull(),
    /** For a list to choose from. Empty for the other kinds. */
    choices: jsonb().$type<string[]>().notNull().default([]),
    /** Otherwise only HR sees it. */
    employeeCanSee: boolean("employee_can_see").notNull().default(false),
    active: boolean().notNull().default(true),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("custom_fields_name_key").on(sql`lower(${table.name})`),
    check(
      "custom_fields_choices",
      sql`(${table.kind} = 'choice') = (jsonb_array_length(${table.choices}) > 0)`
    ),
  ]
)

export const customValues = pgTable(
  "custom_values",
  {
    employeeId: employeeId(),
    fieldId: uuid("field_id")
      .notNull()
      .references(() => customFields.id),
    /** Dates are saved like 2026-01-31. */
    value: text().notNull(),
    updatedAt: updatedAt(),
  },
  (table) => [primaryKey({ columns: [table.employeeId, table.fieldId] })]
)

// Leave settings. A type is switched off, never deleted, and the way it gives
// days stays the same, so saved balances keep their meaning.

export const leaveGrantEnum = pgEnum("leave_grant", [
  "yearly",
  "earned",
  "none",
])

const leaveDays = (name: string) =>
  numeric(name, { precision: 5, scale: 1, mode: "number" })

export const leaveTypes = pgTable(
  "leave_types",
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    grant: leaveGrantEnum().notNull(),
    daysPerYear: leaveDays("days_per_year"),
    workDaysPerDay: integer("work_days_per_day"),
    mostDays: leaveDays("most_days"),
    /** People who join during the year get days for the months left in it. */
    partFirstYear: boolean("part_first_year").notNull().default(false),
    /** Weekends and holidays inside the leave also use up days. */
    countsDaysOff: boolean("counts_days_off").notNull().default(false),
    /** Shown to the person asking, such as which paper HR needs. */
    instructions: text(),
    active: boolean().notNull().default(true),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("leave_types_name_key").on(sql`lower(${table.name})`),
    check(
      "leave_types_yearly",
      sql`(${table.grant} = 'yearly') = (${table.daysPerYear} is not null)`
    ),
    check(
      "leave_types_earned",
      sql`(${table.grant} = 'earned') = (${table.workDaysPerDay} is not null and ${table.mostDays} is not null)`
    ),
    check(
      "leave_types_part_first_year",
      sql`not ${table.partFirstYear} or ${table.grant} = 'yearly'`
    ),
    check(
      "leave_types_positive",
      sql`${table.daysPerYear} > 0 and ${table.workDaysPerDay} > 0 and ${table.mostDays} > 0`
    ),
  ]
)

export const holidays = pgTable("holidays", {
  date: date().primaryKey(),
  name: text().notNull(),
})

// Shifts. Their times are dated, so that shorter hours in Ramadan, for example,
// don't change how earlier days were judged.

export const shifts = pgTable(
  "shifts",
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    active: boolean().notNull().default(true),
    createdAt: createdAt(),
  },
  (table) => [uniqueIndex("shifts_name_key").on(sql`lower(${table.name})`)]
)

export const shiftTimes = pgTable(
  "shift_times",
  {
    shiftId: uuid("shift_id")
      .notNull()
      .references(() => shifts.id),
    effectiveFrom: date("effective_from").notNull(),
    startsAt: time("starts_at", { precision: 0 }).notNull(),
    endsAt: time("ends_at", { precision: 0 }).notNull(),
    graceMinutes: smallint("grace_minutes").notNull(),
    fullDayHours: numeric("full_day_hours", {
      precision: 3,
      scale: 1,
      mode: "number",
    }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.shiftId, table.effectiveFrom] }),
    check(
      "shift_times_same_day",
      sql`${table.startsAt} < ${table.endsAt} and ${table.graceMinutes} >= 0 and ${table.fullDayHours} >= 0`
    ),
  ]
)

/** Only for people whose shift is not the usual one, or was not. */
export const employeeShifts = pgTable(
  "employee_shifts",
  {
    employeeId: employeeId(),
    effectiveFrom: date("effective_from").notNull(),
    shiftId: uuid("shift_id")
      .notNull()
      .references(() => shifts.id),
  },
  (table) => [primaryKey({ columns: [table.employeeId, table.effectiveFrom] })]
)

/**
 * Only for people who don't use the attendance device, or didn't. Without an
 * entry, someone uses it.
 */
export const deviceUse = pgTable(
  "device_use",
  {
    employeeId: employeeId(),
    effectiveFrom: date("effective_from").notNull(),
    usesDevice: boolean("uses_device").notNull(),
  },
  (table) => [primaryKey({ columns: [table.employeeId, table.effectiveFrom] })]
)

/** The number each person has on the attendance device. */
export const deviceNumbers = pgTable("device_numbers", {
  employeeId: uuid("employee_id")
    .primaryKey()
    .references(() => employees.id),
  deviceNumber: text("device_number").notNull().unique(),
})

export const correctionKindEnum = pgEnum("correction_kind", [
  "times",
  "home",
  "visit",
])

/**
 * What a person says about a day, such as a forgotten punch, a day of work from
 * home or a visit to a client. It counts once it is approved, and the punches stay as they are.
 */
export const attendanceCorrections = pgTable(
  "attendance_corrections",
  {
    requestId: uuid("request_id")
      .primaryKey()
      .references(() => requests.id),
    kind: correctionKindEnum().notNull(),
    /** The first day, and the only one for "times". */
    date: date().notNull(),
    endsOn: date("ends_on").notNull(),
    /** For "times" only. */
    startedAt: time("started_at", { precision: 0 }),
    /** Empty if the day wasn't over. Then the last punch counts. */
    endedAt: time("ended_at", { precision: 0 }),
    note: text().notNull(),
  },
  (table) => [
    index("attendance_corrections_date_idx").on(table.date),
    check(
      "attendance_corrections_days",
      sql`${table.date} <= ${table.endsOn} and (${table.kind} <> 'times' or ${table.date} = ${table.endsOn})`
    ),
    check(
      "attendance_corrections_times",
      sql`case when ${table.kind} = 'times' then ${table.startedAt} is not null and (${table.endedAt} is null or ${table.startedAt} < ${table.endedAt}) else ${table.startedAt} is null and ${table.endedAt} is null end`
    ),
  ]
)

/**
 * Every time someone used the attendance device, as the device wrote it. Days
 * are worked out from these. Only the person can change, when HR finds that a
 * number belongs to someone else.
 */
export const punches = pgTable(
  "punches",
  {
    deviceNumber: text("device_number").notNull(),
    punchedAt: timestamp("punched_at", { withTimezone: true }).notNull(),
    /** Empty while nobody has this number. */
    employeeId: uuid("employee_id").references(() => employees.id),
    createdAt: createdAt(),
  },
  (table) => [
    // The same file can be imported twice without doubling anything.
    primaryKey({ columns: [table.deviceNumber, table.punchedAt] }),
    index("punches_employee_idx").on(table.employeeId, table.punchedAt),
    // Every attendance page asks for the newest punch.
    index("punches_time_idx").on(table.punchedAt),
  ]
)

/** One row for the whole office. */
export const officeSettings = pgTable(
  "office_settings",
  {
    id: boolean().primaryKey().default(true),
    /** Days of the week, where 0 is Sunday. */
    weekend: jsonb().$type<number[]>().notNull().default([5, 6]),
    /** Leave is earned from this day on. Older days are opening balances. */
    leaveStartsOn: date("leave_starts_on")
      .notNull()
      .default(sql`(now() at time zone 'Asia/Dhaka')::date`),
    /** For everyone who has no shift of their own. */
    usualShiftId: uuid("usual_shift_id")
      .notNull()
      .references(() => shifts.id),
    /** Attendance is judged from this day on. */
    attendanceStartsOn: date("attendance_starts_on")
      .notNull()
      .default(sql`(now() at time zone 'Asia/Dhaka')::date`),
    /** Whole working days until someone who has to answer is reminded. */
    reminderDays: integer("reminder_days").notNull().default(2),
    /** Whether HR may send important notices by email. */
    emailsNotices: boolean("emails_notices").notNull().default(true),
  },
  (table) => [check("office_settings_one_row", sql`${table.id}`)]
)

// Logins. Having an account with the sign-in service is not enough: a person
// can use the tool only when they also have a row here that is not disabled.

export const users = pgTable(
  "users",
  {
    id: uuid().primaryKey().defaultRandom(),
    /** The sign-in service's ID, saved when the invitation is accepted. */
    authUserId: text("auth_user_id").unique(),
    email: text().notNull(),
    /** Empty for an admin who is not an employee. */
    employeeId: uuid("employee_id")
      .unique()
      .references(() => employees.id),
    disabledAt: timestamp("disabled_at", { withTimezone: true }),
    // What they chose for themselves. Whatever needs them comes anyway.
    /** The one email in the morning. */
    wantsTaskSummary: boolean("wants_task_summary").notNull().default(true),
    /** Emails about answers to their requests. */
    wantsAnswers: boolean("wants_answers").notNull().default(true),
    /** Emails about their memos. */
    wantsMemos: boolean("wants_memos").notNull().default(true),
    /** News about tasks that they only follow, under the bell. */
    wantsFollowed: boolean("wants_followed").notNull().default(true),
    /** Until when the morning email told what is due. */
    tasksSummedAt: timestamp("tasks_summed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [uniqueIndex("users_email_key").on(sql`lower(${table.email})`)]
)

export const emailKindEnum = pgEnum("email_kind", [
  "invitation",
  "request_sent",
  "reminder",
  "request_answered",
  "warning",
  "sign_in_code",
  "task",
  "memo",
  /** Apart from the others, because several in a row are one email. */
  "memo_comment",
  /** One piece of news. The kinds of single features above are older. */
  "news",
  "morning",
])

/**
 * Emails that wait to be sent, and those of the last month. Neon sends the
 * codes itself, so those are here only to be counted.
 */
export const emails = pgTable(
  "emails",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    kind: emailKindEnum().notNull(),
    subject: text().notNull(),
    text: text().notNull(),
    button: text().notNull(),
    /** Where the button leads, such as /requests/1. */
    path: text().notNull(),
    /** Instead of the address of the login. */
    toAddress: text("to_address"),
    newsKind: text("news_kind").$type<NewsKind>(),
    /** Someone has to act, so it goes first and doesn't wait for a quiet day. */
    mustAct: boolean("must_act").notNull().default(false),
    /** What a morning email told, so that it says it once. */
    topics: text().array().notNull().default([]),
    /** Not used anymore. The next release removes it. */
    requestIds: uuid("request_ids").array().notNull().default([]),
    createdAt: createdAt(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    /** The email service refused it for good. */
    failedAt: timestamp("failed_at", { withTimezone: true }),
  },
  (table) => [
    index("emails_waiting_idx")
      .on(table.createdAt)
      .where(sql`${table.sentAt} is null and ${table.failedAt} is null`),
    index("emails_sent_idx").on(table.sentAt),
    index("emails_path_idx").on(table.path),
  ]
)

/**
 * The news under the bell. Each person has their own copy, because only they
 * read it. See worker/news.ts.
 */
export const news = pgTable(
  "news",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text().$type<NewsKind>().notNull(),
    /** Who did it, if it was a person. */
    byUserId: uuid("by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    /** Follows the name, such as "asked for leave", or stands alone. */
    text: text().notNull(),
    /** What it is about, for the screen only. */
    detail: text(),
    /** What it leads to, such as /requests/1. */
    path: text().notNull(),
    status: text().$type<NewsStatus>(),
    at: timestamp({ withTimezone: true }).notNull().defaultNow(),
    readAt: timestamp("read_at", { withTimezone: true }),
    /** When someone did what it asks for. */
    doneAt: timestamp("done_at", { withTimezone: true }),
    /** When a morning email told it, or left it out. */
    summedAt: timestamp("summed_at", { withTimezone: true }),
    /** When they were reminded that it waits for them. */
    remindedAt: timestamp("reminded_at", { withTimezone: true }),
  },
  (table) => [
    index("news_user_idx").on(table.userId, table.id),
    index("news_path_idx").on(table.path),
  ]
)

/** Kinds of news that an admin emails in another way than the usual one. */
export const emailWays = pgTable("email_ways", {
  kind: text().$type<NewsKind>().primaryKey(),
  way: text().$type<EmailWay>().notNull(),
})

/** One row for each copy of this database that was stored and restored well. */
export const backups = pgTable("backups", {
  id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  name: text().notNull(),
  /** In bytes, encrypted. */
  size: integer().notNull(),
})

/** How much of a free limit was used, read once a day. See shared/limits.ts. */
export const usageReadings = pgTable(
  "usage_readings",
  {
    name: text().notNull(),
    readAt: timestamp("read_at", { withTimezone: true }).notNull().defaultNow(),
    used: doublePrecision().notNull(),
  },
  (table) => [primaryKey({ columns: [table.name, table.readAt] })]
)

/** Counts wrong passwords and codes, to slow down someone who is guessing. */
export const signInTries = pgTable(
  "sign_in_tries",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    kind: text().notNull(),
    count: integer().notNull(),
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.kind] })]
)

/** The browsers where someone has signed in before. */
export const knownDevices = pgTable(
  "known_devices",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** SHA-256 of the key in the cookie. */
    keyHash: text("key_hash").notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.keyHash] })]
)

/** The latest code for an admin who signs in on a new device. */
export const deviceCodes = pgTable("device_codes", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  codeHash: text("code_hash").notNull(),
  sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
})

export const userRoles = pgTable(
  "user_roles",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    role: roleEnum().notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.role] })]
)

/**
 * One flow for everything that needs approval. "before" and "after" can hold
 * private details, so only the requester and the people who may decide see them.
 */
export const requests = pgTable(
  "requests",
  {
    id: uuid().primaryKey().defaultRandom(),
    kind: requestKindEnum().notNull(),
    status: requestStatusEnum().notNull().default("pending"),
    /** The employee the request is about, who sent it unless it was entered. */
    employeeId: employeeId(),
    /** For a profile change: the section of the record. */
    section: text(),
    before: jsonb().$type<Record<string, unknown>>().notNull(),
    after: jsonb().$type<Record<string, unknown>>().notNull(),
    /** Leave and attendance need this first, and then HR's answer below. */
    managerApprovedBy: uuid("manager_approved_by").references(() => users.id),
    managerApprovedAt: timestamp("manager_approved_at", { withTimezone: true }),
    decidedBy: uuid("decided_by").references(() => users.id),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    /** Entered for the person by whoever decided it, so nobody had to ask. */
    isEntered: boolean("is_entered").notNull().default(false),
    reason: text(),
    createdAt: createdAt(),
  },
  (table) => [
    index("requests_status_idx").on(table.status, table.createdAt),
    index("requests_employee_idx").on(table.employeeId, table.createdAt),
    uniqueIndex("requests_one_pending_change_key")
      .on(table.employeeId, table.section)
      .where(
        sql`${table.kind} = 'profile_change' and ${table.status} = 'pending'`
      ),
    check(
      "requests_profile_change_section",
      sql`(${table.kind} = 'profile_change') = (${table.section} is not null)`
    ),
    check(
      "requests_manager_approval_recorded",
      sql`(${table.managerApprovedBy} is null) = (${table.managerApprovedAt} is null)`
    ),
    check(
      "requests_decision_recorded",
      sql`case when ${table.status} in ('pending', 'withdrawn') then ${table.decidedBy} is null and ${table.decidedAt} is null else ${table.decidedBy} is not null and ${table.decidedAt} is not null end`
    ),
    check(
      "requests_refusal_has_reason",
      sql`${table.status} <> 'refused' or length(trim(coalesce(${table.reason}, ''))) > 0`
    ),
  ]
)

/**
 * Who viewed or changed what. The database refuses edits and deletions.
 * "details" names the fields involved, never their sensitive values.
 */
export const activityLog = pgTable(
  "activity_log",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    at: timestamp({ withTimezone: true }).notNull().defaultNow(),
    /** Empty for work the system does by itself. */
    actorId: uuid("actor_id").references(() => users.id),
    action: text().notNull(),
    /** No reference, because the log outlives a record added by mistake. */
    employeeId: uuid("employee_id"),
    details: jsonb().notNull().default({}),
  },
  (table) => [
    index("activity_log_employee_idx").on(table.employeeId, table.at),
    index("activity_log_actor_idx").on(table.actorId, table.at),
  ]
)

export const halfDayEnum = pgEnum("half_day", ["morning", "afternoon"])

/** The part of a request that only leave has. */
export const leaveRequests = pgTable(
  "leave_requests",
  {
    requestId: uuid("request_id")
      .primaryKey()
      .references(() => requests.id),
    typeId: uuid("type_id")
      .notNull()
      .references(() => leaveTypes.id),
    startsOn: date("starts_on").notNull(),
    endsOn: date("ends_on").notNull(),
    halfDay: halfDayEnum("half_day"),
    /** Counted when it was sent, and again when a holiday changes. Such as { "2026": 3 }. */
    daysByYear: jsonb("days_by_year").$type<Record<string, number>>().notNull(),
    note: text(),
  },
  (table) => [
    index("leave_requests_dates_idx").on(table.startsOn, table.endsOn),
    check(
      "leave_requests_dates",
      sql`${table.startsOn} <= ${table.endsOn} and (${table.halfDay} is null or ${table.startsOn} = ${table.endsOn})`
    ),
  ]
)

// Leave balances. Every day added or used is its own row, and the balance is
// their total. Rows are never changed, so any balance can be explained.

export const leaveEntryKindEnum = pgEnum("leave_entry_kind", [
  "granted",
  "corrected",
  "used",
  "returned",
])

export const leaveEntries = pgTable(
  "leave_entries",
  {
    id: uuid().primaryKey().defaultRandom(),
    employeeId: employeeId(),
    typeId: uuid("type_id")
      .notNull()
      .references(() => leaveTypes.id),
    kind: leaveEntryKindEnum().notNull(),
    /** The calendar year of the balance. */
    year: integer().notNull(),
    /** Below zero when days were used or taken away. */
    days: leaveDays("days").notNull(),
    note: text(),
    requestId: uuid("request_id").references(() => requests.id),
    /** Empty for days that the tool gave by itself. */
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: createdAt(),
  },
  (table) => [
    index("leave_entries_balance_idx").on(
      table.employeeId,
      table.typeId,
      table.year
    ),
    index("leave_entries_request_idx").on(table.requestId),
    uniqueIndex("leave_entries_one_grant_key")
      .on(table.employeeId, table.typeId, table.year)
      .where(sql`${table.kind} = 'granted'`),
    check(
      "leave_entries_request",
      sql`(${table.kind} in ('used', 'returned')) = (${table.requestId} is not null)`
    ),
    check(
      "leave_entries_correction",
      sql`${table.kind} <> 'corrected' or (${table.createdBy} is not null and length(trim(coalesce(${table.note}, ''))) > 0)`
    ),
  ]
)

// Company equipment. Who has a thing is its own dated entry, so its history
// stays when it moves on to the next person.

export const equipmentStateEnum = pgEnum("equipment_state", [
  "in_use",
  "lost",
  "sold",
  /** Broken, or kept for spare parts. */
  "retired",
])

export const equipment = pgTable(
  "equipment",
  {
    id: uuid().primaryKey().defaultRandom(),
    typeId: uuid("type_id")
      .notNull()
      .references(() => equipmentTypes.id),
    name: text().notNull(),
    /** The number on the company's own sticker, if it has one. */
    tag: text(),
    serialNumber: text("serial_number"),
    note: text(),
    state: equipmentStateEnum().notNull().default("in_use"),
    /** For everyone, such as a printer, so nobody gets it. */
    shared: boolean().notNull().default(false),
    /** Where it stands or is kept. */
    location: text(),
    purchasedOn: date("purchased_on"),
    /** In whole taka, like the cost of a repair. */
    price: integer(),
    supplier: text(),
    warrantyEndsOn: date("warranty_ends_on"),
    /** Not used anymore. The next release removes it. */
    warrantyEmailedFor: date("warranty_emailed_for"),
    createdAt: createdAt(),
  },
  (table) => [uniqueIndex("equipment_tag_key").on(sql`lower(${table.tag})`)]
)

export const equipmentHolders = pgTable(
  "equipment_holders",
  {
    id: uuid().primaryKey().defaultRandom(),
    equipmentId: uuid("equipment_id")
      .notNull()
      .references(() => equipment.id),
    employeeId: employeeId(),
    givenOn: date("given_on").notNull(),
    returnedOn: date("returned_on"),
    /** What HR wrote when it came back, such as its condition. */
    note: text(),
    createdAt: createdAt(),
  },
  (table) => [
    index("equipment_holders_employee_idx").on(table.employeeId),
    index("equipment_holders_equipment_idx").on(table.equipmentId),
    uniqueIndex("equipment_holders_one_now_key")
      .on(table.equipmentId)
      .where(sql`${table.returnedOn} is null`),
    check(
      "equipment_holders_dates",
      sql`${table.returnedOn} is null or ${table.givenOn} <= ${table.returnedOn}`
    ),
  ]
)

/** Without a last day, it is still being repaired. */
export const equipmentRepairs = pgTable(
  "equipment_repairs",
  {
    id: uuid().primaryKey().defaultRandom(),
    equipmentId: uuid("equipment_id")
      .notNull()
      .references(() => equipment.id),
    problem: text().notNull(),
    /** Who repairs it, such as a shop. */
    repairer: text(),
    startedOn: date("started_on").notNull(),
    endedOn: date("ended_on"),
    /** What was done. */
    work: text(),
    cost: integer(),
    createdAt: createdAt(),
  },
  (table) => [
    index("equipment_repairs_equipment_idx").on(table.equipmentId),
    uniqueIndex("equipment_repairs_one_now_key")
      .on(table.equipmentId)
      .where(sql`${table.endedOn} is null`),
    check(
      "equipment_repairs_dates",
      sql`${table.endedOn} is null or ${table.startedOn} <= ${table.endedOn}`
    ),
  ]
)

// Office requests: what employees ask of IT, such as a laptop or a repair.
// They are apart from the requests above, which change someone's own record.

export const officeKindEnum = pgEnum("office_kind", [
  "equipment",
  "repair",
  "it_help",
  "stationery",
  "other",
])

export const officeStatusEnum = pgEnum("office_status", [
  /** Waits for the manager. Only for new equipment. */
  "pending",
  /** Waits for IT. */
  "new",
  "in_progress",
  "done",
  "refused",
  "withdrawn",
])

export const officeRequests = pgTable(
  "office_requests",
  {
    id: uuid().primaryKey().defaultRandom(),
    employeeId: employeeId(),
    kind: officeKindEnum().notNull(),
    subject: text().notNull(),
    details: text(),
    status: officeStatusEnum().notNull(),
    /** What the person has and wants repaired. */
    equipmentId: uuid("equipment_id").references(() => equipment.id),
    /** What the person got because of it. */
    givenEquipmentId: uuid("given_equipment_id").references(() => equipment.id),
    /** When the person last opened it, so the bell knows what is new. */
    seenAt: timestamp("seen_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (table) => [
    index("office_requests_employee_idx").on(table.employeeId),
    index("office_requests_open_idx")
      .on(table.createdAt)
      .where(sql`${table.status} in ('pending', 'new', 'in_progress')`),
    check(
      "office_requests_pending",
      sql`${table.status} <> 'pending' or ${table.kind} = 'equipment'`
    ),
    check(
      "office_requests_equipment",
      sql`${table.equipmentId} is null or ${table.kind} = 'repair'`
    ),
  ]
)

export const officeEventEnum = pgEnum("office_event", [
  "message",
  "approved",
  "started",
  "done",
  "refused",
  "reopened",
  "withdrawn",
])

/** What happened after it was sent, and what people wrote to each other. */
export const officeEvents = pgTable(
  "office_events",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => officeRequests.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    kind: officeEventEnum().notNull(),
    message: text(),
    at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("office_events_request_idx").on(table.requestId, table.id),
    check(
      "office_events_message",
      sql`${table.kind} not in ('message', 'refused', 'reopened') or length(trim(coalesce(${table.message}, ''))) > 0`
    ),
  ]
)

// Letters. HR writes one from a template, and the letter keeps its own text.

export const letterTemplates = pgTable(
  "letter_templates",
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    /** Parts such as [Full name] are filled in for each person. */
    body: text().notNull(),
    active: boolean().notNull().default(true),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("letter_templates_name_key").on(sql`lower(${table.name})`),
  ]
)

/** Only HR sees these, because a letter can name a salary. */
export const letters = pgTable(
  "letters",
  {
    id: uuid().primaryKey().defaultRandom(),
    employeeId: employeeId(),
    title: text().notNull(),
    body: text().notNull(),
    writtenBy: uuid("written_by")
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (table) => [index("letters_employee_idx").on(table.employeeId)]
)

// Notices. HR writes one, and everyone who can sign in sees it.

export const notices = pgTable("notices", {
  id: uuid().primaryKey().defaultRandom(),
  title: text().notNull(),
  body: text().notNull(),
  /** The last day on the home page. Later it is only in the list. */
  shownUntil: date("shown_until").notNull(),
  /** Also in the morning email of whoever hasn't opened it. */
  isImportant: boolean("is_important").notNull().default(false),
  writtenBy: uuid("written_by")
    .notNull()
    .references(() => users.id),
  createdAt: createdAt(),
  changedAt: timestamp("changed_at", { withTimezone: true }),
})

/** Who opened a notice, so that it is new only once. */
export const noticeReads = pgTable(
  "notice_reads",
  {
    noticeId: uuid("notice_id")
      .notNull()
      .references(() => notices.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
  },
  (table) => [primaryKey({ columns: [table.noticeId, table.userId] })]
)

// Tasks that people give to themselves, to a colleague, or to HR or IT.

export const taskStatusEnum = pgEnum("task_status", [
  "todo",
  "in_progress",
  "to_check",
  "done",
  "cancelled",
])
export const taskPriorityEnum = pgEnum("task_priority", [
  "low",
  "medium",
  "high",
  "urgent",
])
export const taskTeamEnum = pgEnum("task_team", ["hr", "it"])

/** Joining and leaving are the same for everyone, so HR does them alike. */
export const projectKindEnum = pgEnum("project_kind", ["joining", "leaving"])

/** Tasks that belong together, with the people who work on them. */
export const projects = pgTable(
  "projects",
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    description: text(),
    /** Decides about the project, its members and its tasks. */
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => employees.id),
    /** Everyone can read it. Otherwise only the owner and the members. */
    isOpen: boolean("is_open").notNull().default(false),
    endsOn: date("ends_on"),
    createdAt: createdAt(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    /** For someone who joins or leaves. Then only HR sees all of it. */
    kind: projectKindEnum(),
    aboutId: uuid("about_id").references(() => employees.id),
    /** The joining date, or the last day at work. */
    aboutDate: date("about_date"),
  },
  (table) => [
    index("projects_owner_idx").on(table.ownerId),
    index("projects_about_idx").on(table.aboutId),
    check(
      "projects_about",
      sql`(${table.kind} is null) = (${table.aboutId} is null)
        and (${table.kind} is null) = (${table.aboutDate} is null)
        and (${table.kind} is null or not ${table.isOpen})`
    ),
  ]
)

export const projectMembers = pgTable(
  "project_members",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    employeeId: employeeId(),
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.employeeId] }),
    index("project_members_employee_idx").on(table.employeeId),
  ]
)

export const taskRepeatEnum = pgEnum("task_repeat", [
  "day",
  "week",
  "month",
  "year",
])

export const tasks = pgTable(
  "tasks",
  {
    id: uuid().primaryKey().defaultRandom(),
    title: text().notNull(),
    details: text(),
    status: taskStatusEnum().notNull().default("todo"),
    priority: taskPriorityEnum().notNull().default("medium"),
    dueOn: date("due_on"),
    /** The one person responsible. Empty until someone in the team takes it. */
    assigneeId: uuid("assignee_id").references(() => employees.id),
    /** For a task that was given to HR or IT, also after someone took it. */
    team: taskTeamEnum(),
    givenBy: uuid("given_by")
      .notNull()
      .references(() => users.id),
    /** Whoever gave it wants to see the result before it is done. */
    needsCheck: boolean("needs_check").notNull().default(false),
    /** Someone's own task, which their manager doesn't see. */
    isPrivate: boolean("is_private").notNull().default(false),
    projectId: uuid("project_id").references(() => projects.id),
    /** Once it is done, the next one comes. */
    repeats: taskRepeatEnum(),
    /** The day that its days count from. */
    repeatsFrom: date("repeats_from"),
    createdAt: createdAt(),
    /** When it was done or cancelled. */
    closedAt: timestamp("closed_at", { withTimezone: true }),
  },
  (table) => [
    index("tasks_assignee_idx").on(table.assigneeId, table.status),
    index("tasks_given_by_idx").on(table.givenBy, table.status),
    index("tasks_team_idx")
      .on(table.team)
      .where(sql`${table.assigneeId} is null`),
    index("tasks_project_idx").on(table.projectId),
    // The members of a project see all of its tasks.
    check(
      "tasks_private",
      sql`not ${table.isPrivate} or ${table.projectId} is null`
    ),
    check(
      "tasks_repeats",
      sql`(${table.repeats} is null) = (${table.repeatsFrom} is null)
        and (${table.repeats} is null or ${table.dueOn} is not null)`
    ),
    check(
      "tasks_for_someone",
      sql`${table.assigneeId} is not null or ${table.team} is not null`
    ),
    check(
      "tasks_closed",
      sql`(${table.closedAt} is not null) = (${table.status} in ('done', 'cancelled'))`
    ),
  ]
)

/** The tasks of work that comes back. Starting a project copies them. */
export const templates = pgTable("templates", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  description: text(),
  /** There is one for joining and one for leaving, and only HR uses them. */
  kind: projectKindEnum().unique(),
  createdAt: createdAt(),
})

/**
 * "self" is whoever starts the project, or the person who joins or leaves, and
 * "manager" is their manager.
 */
export const templateDoerEnum = pgEnum("template_doer", [
  "self",
  "manager",
  "hr",
  "it",
  "someone",
])

export const templateTasks = pgTable(
  "template_tasks",
  {
    id: uuid().primaryKey().defaultRandom(),
    templateId: uuid("template_id")
      .notNull()
      .references(() => templates.id, { onDelete: "cascade" }),
    title: text().notNull(),
    details: text(),
    /** Days after the main date. Below zero is before it. */
    days: smallint(),
    doer: templateDoerEnum().notNull(),
    /** For "someone" only. */
    personId: uuid("person_id").references(() => employees.id),
    priority: taskPriorityEnum().notNull().default("medium"),
    steps: text().array().notNull().default([]),
  },
  (table) => [
    index("template_tasks_template_idx").on(table.templateId),
    check(
      "template_tasks_person",
      sql`(${table.doer} = 'someone') = (${table.personId} is not null)`
    ),
  ]
)

/** People who can read a task and write on it, besides those who do it. */
export const taskFollowers = pgTable(
  "task_followers",
  {
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id),
    employeeId: employeeId(),
  },
  (table) => [
    primaryKey({ columns: [table.taskId, table.employeeId] }),
    index("task_followers_employee_idx").on(table.employeeId),
  ]
)

/** The last thing that someone saw on a task, so the bell knows what is new. */
export const taskViews = pgTable(
  "task_views",
  {
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    /** The ID of an event. A time could hide what was saved meanwhile. */
    seenEvent: bigint("seen_event", { mode: "number" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.taskId, table.userId] })]
)

/** A short list to tick off inside a task. */
export const taskSteps = pgTable(
  "task_steps",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id),
    title: text().notNull(),
    isDone: boolean("is_done").notNull().default(false),
  },
  (table) => [index("task_steps_task_idx").on(table.taskId, table.id)]
)

export const taskEventEnum = pgEnum("task_event", [
  "created",
  "comment",
  "changed",
  "assigned",
  "taken",
  "handed_back",
  "started",
  "stopped",
  "sent_to_check",
  "sent_back",
  "done",
  "reopened",
  "cancelled",
  "repeated",
  "handed_over",
])

/** The history of a task, with what people wrote on it. */
export const taskEvents = pgTable(
  "task_events",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    kind: taskEventEnum().notNull(),
    message: text(),
    /** The people named in a comment. */
    mentions: uuid().array().notNull().default([]),
    /** For "changed": the names of the fields. */
    changed: text().array().notNull().default([]),
    /** For "assigned": who got it. */
    assigneeId: uuid("assignee_id").references(() => employees.id),
    team: taskTeamEnum(),
    at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("task_events_task_idx").on(table.taskId, table.id),
    check(
      "task_events_message",
      sql`${table.kind} not in ('comment', 'sent_back', 'handed_back') or length(trim(coalesce(${table.message}, ''))) > 0`
    ),
  ]
)

/**
 * Files of a request, a thing, a notice or a task. Only a repeating task shares
 * its files, with the one that comes after it.
 */
export const attachedFiles = pgTable(
  "attached_files",
  {
    fileId: uuid("file_id")
      .notNull()
      .references(() => files.id, { onDelete: "cascade" }),
    /** Such as a sick note. */
    leaveRequestId: uuid("leave_request_id").references(() => requests.id),
    equipmentId: uuid("equipment_id").references(() => equipment.id),
    officeRequestId: uuid("office_request_id").references(
      () => officeRequests.id
    ),
    noticeId: uuid("notice_id").references(() => notices.id, {
      onDelete: "cascade",
    }),
    taskId: uuid("task_id").references(() => tasks.id),
    /** Also for the next one, if the task repeats. */
    isForNext: boolean("is_for_next").notNull().default(false),
  },
  (table) => [
    unique("attached_files_once")
      .on(table.fileId, table.taskId)
      .nullsNotDistinct(),
    index("attached_files_leave_idx").on(table.leaveRequestId),
    index("attached_files_equipment_idx").on(table.equipmentId),
    index("attached_files_office_idx").on(table.officeRequestId),
    index("attached_files_notice_idx").on(table.noticeId),
    index("attached_files_task_idx").on(table.taskId),
    check(
      "attached_files_one_place",
      sql`num_nonnulls(${table.leaveRequestId}, ${table.equipmentId}, ${table.officeRequestId}, ${table.noticeId}, ${table.taskId}) = 1`
    ),
  ]
)

// Office memos. People sign them one after the other.

/** Someone's own signature, encrypted. A new one never changes old memos. */
export const signatures = pgTable(
  "signatures",
  {
    id: uuid().primaryKey().defaultRandom(),
    employeeId: employeeId(),
    imageEncrypted: bytea("image_encrypted").notNull(),
    createdAt: createdAt(),
    /** Empty for the one that is used now. */
    replacedAt: timestamp("replaced_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("signatures_current_key")
      .on(table.employeeId)
      .where(sql`${table.replacedAt} is null`),
  ]
)

/** Where someone signs, in shares of the page. All empty until it is chosen. */
const boxColumns = () => ({
  page: integer(),
  x: doublePrecision(),
  y: doublePrecision(),
  width: doublePrecision(),
  height: doublePrecision(),
})
const isWholeBox = (
  table: Record<keyof ReturnType<typeof boxColumns>, AnyPgColumn>
) =>
  sql`num_nulls(${table.page}, ${table.x}, ${table.y}, ${table.width}, ${table.height}) in (0, 5)`

export const memoStatusEnum = pgEnum("memo_status", memoStatuses)
/** How people approve it. */
export const memoKindEnum = pgEnum("memo_kind", memoKinds)

/**
 * Memos to start new ones from. Admins make them, in a draft that is hidden
 * from the memos (memos.isTemplate). Only what they saved stands here.
 */
export const memoTemplates = pgTable(
  "memo_templates",
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Also its name in the list. */
    subject: text().notNull(),
    kind: memoKindEnum().notNull().default("sign"),
    /** Not used anymore. It goes in the next database change. */
    role: text().notNull().default(""),
    /** Where whoever writes a memo from it signs. */
    ...boxColumns(),
    changedBy: uuid("changed_by")
      .notNull()
      .references(() => users.id),
    changedAt: timestamp("changed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [check("memo_templates_box", isWholeBox(table))]
)

export const memos = pgTable(
  "memos",
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Such as NZ/MEMO/2026/0001, from the first publishing on. */
    number: text().unique(),
    /** Of the last published version. */
    subject: text().notNull(),
    status: memoStatusEnum().notNull().default("draft"),
    initiatorId: uuid("initiator_id")
      .notNull()
      .references(() => employees.id),
    createdAt: createdAt(),
    changedAt: timestamp("changed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    /** An admin prepares a template in it. Nobody ever signs it. */
    isTemplate: boolean("is_template").notNull().default(false),
    /** The template that it started from, or that it is going to change. */
    templateId: uuid("template_id").references(() => memoTemplates.id, {
      onDelete: "set null",
    }),
    /** The earlier memo that it started from. */
    earlierId: uuid("earlier_id").references((): AnyPgColumn => memos.id, {
      onDelete: "set null",
    }),
    /** The Word file that it started with, to know whether it was changed. */
    firstWordId: uuid("first_word_id").references(() => files.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("memos_initiator_idx").on(table.initiatorId),
    check(
      "memos_template",
      sql`not ${table.isTemplate} or ${table.status} = 'draft'`
    ),
    check(
      "memos_number",
      sql`(${table.status} = 'draft') = (${table.number} is null)`
    ),
  ]
)

/** The last number of each year. A number is never given twice. */
export const memoNumbers = pgTable("memo_numbers", {
  year: integer().primaryKey(),
  last: integer().notNull(),
})

export const memoOutcomeEnum = pgEnum("memo_outcome", [
  "returned",
  "taken_back",
  "approved",
  "cancelled",
])

/** A published version never changes. The next one is prepared beside it. */
export const memoVersions = pgTable(
  "memo_versions",
  {
    id: uuid().primaryKey().defaultRandom(),
    memoId: uuid("memo_id")
      .notNull()
      .references(() => memos.id, { onDelete: "cascade" }),
    version: integer().notNull(),
    subject: text().notNull(),
    note: text(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    outcome: memoOutcomeEnum(),
    kind: memoKindEnum().notNull().default("sign"),
    /** Who added what was signed on paper, when, and where the paper is. */
    paperAddedBy: uuid("paper_added_by").references(() => users.id),
    paperAddedAt: timestamp("paper_added_at", { withTimezone: true }),
    paperPlace: text("paper_place"),
  },
  (table) => [
    unique("memo_versions_key").on(table.memoId, table.version),
    check(
      "memo_versions_outcome",
      sql`${table.outcome} is null or ${table.publishedAt} is not null`
    ),
    check(
      "memo_versions_paper",
      sql`(${table.paperAddedAt} is null) = (${table.paperAddedBy} is null)
        and (${table.paperPlace} is null or ${table.paperAddedAt} is not null)`
    ),
  ]
)

export const memoFileKindEnum = pgEnum("memo_file_kind", [
  "word",
  "pdf",
  "attachment",
  /** Signed on paper. */
  "paper",
  /** The same, until its initiator says that it is complete. */
  "new_paper",
])

/** Versions share the files that stayed the same, and so do memos and templates. */
export const memoFiles = pgTable(
  "memo_files",
  {
    versionId: uuid("version_id")
      .notNull()
      .references(() => memoVersions.id, { onDelete: "cascade" }),
    fileId: uuid("file_id")
      .notNull()
      .references(() => files.id, { onDelete: "cascade" }),
    kind: memoFileKindEnum().notNull(),
    /** Of a PDF, so that no signature is placed behind the last one. */
    pages: integer(),
  },
  (table) => [
    primaryKey({ columns: [table.versionId, table.fileId] }),
    index("memo_files_file_idx").on(table.fileId),
    check(
      "memo_files_pages",
      sql`(${table.kind} = 'pdf') = (${table.pages} is not null)`
    ),
  ]
)

/**
 * The private address at which Word opens and saves the file of a version that
 * is being prepared. Word can't sign in, so the address itself has a key. See
 * worker/word-link.ts.
 */
export const wordLinks = pgTable("word_links", {
  versionId: uuid("version_id")
    .primaryKey()
    .references(() => memoVersions.id, { onDelete: "cascade" }),
  /** Everything happens in their name, and only as long as they may do it. */
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  /** SHA-256 of the key, to find it. */
  keyHash: text("key_hash").notNull().unique(),
  /** Encrypted, so that the same person gets the same address again. */
  keyEncrypted: bytea("key_encrypted").notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }).notNull().defaultNow(),
  /**
   * When Word last fetched the file. In Protected View it does only that, and
   * locks the file once someone clicks Enable Editing.
   */
  readAt: timestamp("read_at", { withTimezone: true }),
  /** When Word last closed a file that it could change. */
  closedAt: timestamp("closed_at", { withTimezone: true }),
  /** Word has the file open. It says so again every few minutes. */
  lockToken: text("lock_token"),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  /** The last save, and the file that came with it. */
  savedAt: timestamp("saved_at", { withTimezone: true }),
  fileId: uuid("file_id").references(() => files.id, { onDelete: "set null" }),
})

/** Who signs a version, in this order. The first is its initiator. */
export const memoSteps = pgTable(
  "memo_steps",
  {
    id: uuid().primaryKey().defaultRandom(),
    versionId: uuid("version_id")
      .notNull()
      .references(() => memoVersions.id, { onDelete: "cascade" }),
    position: integer().notNull(),
    employeeId: employeeId(),
    /** Not used anymore. It goes in the next database change. */
    role: text().notNull().default(""),
    ...boxColumns(),
    signedAt: timestamp("signed_at", { withTimezone: true }),
    returnedAt: timestamp("returned_at", { withTimezone: true }),
    reason: text(),
    signatureId: uuid("signature_id").references(() => signatures.id),
    /** SHA-256 of the exact PDF that they signed. */
    signedFingerprint: text("signed_fingerprint"),
  },
  (table) => [
    unique("memo_steps_position_key").on(table.versionId, table.position),
    // An admin can also be an approver in a template that they prepare.
    uniqueIndex("memo_steps_person_key")
      .on(table.versionId, table.employeeId)
      .where(sql`${table.position} > 0`),
    index("memo_steps_person_idx").on(table.employeeId),
    check("memo_steps_box", isWholeBox(table)),
    // Only someone without a place on the pages can sign without a picture.
    // That is how people approve a memo that nobody signs in the app.
    check(
      "memo_steps_signed",
      sql`(${table.signedAt} is null) = (${table.signedFingerprint} is null)
        and (${table.signatureId} is null or ${table.signedAt} is not null)
        and (${table.signedAt} is null or ${table.signatureId} is not null or ${table.page} is null)`
    ),
    check(
      "memo_steps_returned",
      sql`${table.returnedAt} is null or ${table.signedAt} is null`
    ),
  ]
)

/** They can read it once it is approved. */
export const memoCopies = pgTable(
  "memo_copies",
  {
    memoId: uuid("memo_id")
      .notNull()
      .references(() => memos.id, { onDelete: "cascade" }),
    employeeId: employeeId(),
  },
  (table) => [
    primaryKey({ columns: [table.memoId, table.employeeId] }),
    index("memo_copies_person_idx").on(table.employeeId),
  ]
)

/** Everyone who signs after the writer, in this order from 1 on. */
export const memoTemplateSteps = pgTable(
  "memo_template_steps",
  {
    templateId: uuid("template_id")
      .notNull()
      .references(() => memoTemplates.id, { onDelete: "cascade" }),
    position: integer().notNull(),
    employeeId: employeeId(),
    /** Not used anymore. It goes in the next database change. */
    role: text().notNull().default(""),
    ...boxColumns(),
  },
  (table) => [
    primaryKey({ columns: [table.templateId, table.position] }),
    unique("memo_template_steps_person_key").on(
      table.templateId,
      table.employeeId
    ),
    index("memo_template_steps_person_idx").on(table.employeeId),
    check("memo_template_steps_box", isWholeBox(table)),
  ]
)

export const memoTemplateCopies = pgTable(
  "memo_template_copies",
  {
    templateId: uuid("template_id")
      .notNull()
      .references(() => memoTemplates.id, { onDelete: "cascade" }),
    employeeId: employeeId(),
  },
  (table) => [
    primaryKey({ columns: [table.templateId, table.employeeId] }),
    index("memo_template_copies_person_idx").on(table.employeeId),
  ]
)

/** Memos that start from it share these files. */
export const memoTemplateFiles = pgTable(
  "memo_template_files",
  {
    templateId: uuid("template_id")
      .notNull()
      .references(() => memoTemplates.id, { onDelete: "cascade" }),
    fileId: uuid("file_id")
      .notNull()
      .references(() => files.id, { onDelete: "cascade" }),
    kind: memoFileKindEnum().notNull(),
    pages: integer(),
  },
  (table) => [
    primaryKey({ columns: [table.templateId, table.fileId] }),
    index("memo_template_files_file_idx").on(table.fileId),
  ]
)

/** When someone last saw it, so the bell knows what is new. */
export const memoViews = pgTable(
  "memo_views",
  {
    memoId: uuid("memo_id")
      .notNull()
      .references(() => memos.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    seenAt: timestamp("seen_at", { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.memoId, table.userId] })]
)

export const memoEventEnum = pgEnum("memo_event", memoEventKinds)

/** What happened, for good. Nobody can change it. */
export const memoEvents = pgTable(
  "memo_events",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    memoId: uuid("memo_id")
      .notNull()
      .references(() => memos.id),
    versionId: uuid("version_id")
      .notNull()
      .references(() => memoVersions.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    kind: memoEventEnum().notNull(),
    message: text(),
    /** For "replaced" and "handed_over": who had it, and who has it now. */
    fromId: uuid("from_id").references(() => employees.id),
    toId: uuid("to_id").references(() => employees.id),
    at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("memo_events_memo_idx").on(table.memoId, table.id),
    check(
      "memo_events_message",
      sql`${table.kind} <> 'replaced' or length(trim(coalesce(${table.message}, ''))) > 0`
    ),
  ]
)

/** What people mark on a page, beside the memo itself. */
export const memoMarks = pgTable(
  "memo_marks",
  {
    id: uuid().primaryKey().defaultRandom(),
    versionId: uuid("version_id")
      .notNull()
      .references(() => memoVersions.id),
    memoId: uuid("memo_id")
      .notNull()
      .references(() => memos.id),
    page: integer().notNull(),
    shape: jsonb().$type<MemoMarkShape>().notNull(),
    text: text(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
    /** Until then, only whoever made it knows it. */
    sharedAt: timestamp("shared_at", { withTimezone: true }),
    /** Counted in each memo. */
    number: integer(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolvedBy: uuid("resolved_by").references(() => users.id),
  },
  (table) => [
    unique("memo_marks_number_key").on(table.memoId, table.number),
    check(
      "memo_marks_shared",
      sql`(${table.sharedAt} is null) = (${table.number} is null)`
    ),
    check(
      "memo_marks_resolved",
      sql`(${table.resolvedAt} is null) = (${table.resolvedBy} is null)
        and (${table.resolvedAt} is null or ${table.sharedAt} is not null)`
    ),
  ]
)

export const memoReplies = pgTable(
  "memo_replies",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    markId: uuid("mark_id")
      .notNull()
      .references(() => memoMarks.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    text: text().notNull(),
    at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("memo_replies_mark_idx").on(table.markId, table.id)]
)
