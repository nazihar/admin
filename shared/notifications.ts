// Every kind of news in the app: who hears about it, and whether it is emailed.
// The server decides with this list, and Settings shows it to admins.

/** At once, in the one email each morning, or only under the bell. */
export const emailWays = ["at_once", "morning", "never"] as const
export type EmailWay = (typeof emailWays)[number]

export const newsAreas = [
  "logins",
  "requests",
  "records",
  "notices",
  "office",
  "tasks",
  "memos",
  "system",
] as const
export type NewsArea = (typeof newsAreas)[number]

type Kind = {
  area: NewsArea
  what: string
  who: string
  email: EmailWay
  /** Someone has to act, or it protects a login, so nobody can change it. */
  isFixed?: true
  /** Not under the bell, because Home shows it until it is done. */
  isOnHome?: true
  /** An email that would make no sense under the bell. */
  isOnlyEmail?: true
  /** For several in the morning email, after their number. */
  many?: string
}

export const newsKinds = {
  login_given: {
    area: "logins",
    what: "New login, or a login moved to another address",
    who: "That person",
    email: "at_once",
    isFixed: true,
    isOnlyEmail: true,
  },
  sign_in_code: {
    area: "logins",
    what: "Code for a password, or for an admin on a new device",
    who: "That person",
    email: "at_once",
    isFixed: true,
    isOnlyEmail: true,
  },
  password_set: {
    area: "logins",
    what: "Password set or changed",
    who: "That person",
    email: "at_once",
    isFixed: true,
    isOnlyEmail: true,
  },
  login_paused: {
    area: "logins",
    what: "Login paused after five wrong passwords",
    who: "That person by email, admins under the bell",
    email: "at_once",
    isFixed: true,
  },
  roles_changed: {
    area: "logins",
    what: "HR, IT or admin role given or taken away",
    who: "That person and the other admins",
    email: "at_once",
    isFixed: true,
  },
  login_moved: {
    area: "logins",
    what: "Login moved to another email address",
    who: "The address from before, and the other admins",
    email: "at_once",
    isFixed: true,
  },
  ids_shown: {
    area: "logins",
    what: "Someone showed 10 or more ID numbers in an hour",
    who: "The other admins",
    email: "at_once",
    isFixed: true,
  },

  request_sent: {
    area: "requests",
    what: "Leave or attendance request sent",
    who: "Whoever answers first, usually the manager",
    email: "at_once",
    isFixed: true,
  },
  request_second: {
    area: "requests",
    what: "Manager approved, and HR has to answer",
    who: "HR. At once if leave starts today or tomorrow",
    email: "morning",
    many: "requests are approved by the manager and wait for your answer",
  },
  request_unanswered: {
    area: "requests",
    what: "Manager didn't answer in time",
    who: "HR",
    email: "morning",
    many: "requests wait for you, because the manager didn't answer",
  },
  request_answered: {
    area: "requests",
    what: "Leave or attendance request approved or refused",
    who: "The person who asked",
    email: "at_once",
    many: "of your requests were answered",
  },
  request_final: {
    area: "requests",
    what: "HR gave the final answer",
    who: "The manager who approved it",
    email: "never",
    many: "requests that you approved have a final answer",
  },
  request_entered: {
    area: "requests",
    what: "HR enters, corrects or shortens leave or attendance",
    who: "The person",
    email: "at_once",
    many: "changes to your leave or attendance were entered",
  },
  team_entered: {
    area: "requests",
    what: "HR enters, corrects or shortens leave or attendance",
    who: "The person's manager",
    email: "never",
    many: "changes to your team's leave or attendance were entered",
  },
  leave_cancelled: {
    area: "requests",
    what: "Approved leave cancelled",
    who: "The person and their manager, except whoever did it",
    email: "at_once",
    many: "approved leaves were cancelled",
  },
  own_leave_cancelled: {
    area: "requests",
    what: "Someone cancels their own approved leave",
    who: "HR",
    email: "never",
    many: "people cancelled their approved leave",
  },
  leave_days_changed: {
    area: "requests",
    what: "A holiday changes approved leave",
    who: "The person",
    email: "morning",
    many: "of your approved leaves changed because of a holiday",
  },
  leave_file_added: {
    area: "requests",
    what: "A file is added to leave that was already sent",
    who: "HR only, never the manager",
    email: "never",
    many: "leave requests have a new file",
  },

  change_suggested: {
    area: "records",
    what: "Someone suggests a change to their record",
    who: "HR",
    email: "morning",
    many: "suggested changes to records wait for your answer",
  },
  change_answered: {
    area: "records",
    what: "HR approves or refuses a suggested change",
    who: "The person",
    email: "at_once",
    many: "of your suggested changes were answered",
  },
  own_details_changed: {
    area: "records",
    what: "Someone changes their own contacts, address or photo",
    who: "HR",
    email: "never",
    many: "people changed their own details",
  },
  document_sent: {
    area: "records",
    what: "Someone sends in a document",
    who: "HR",
    email: "morning",
    many: "documents wait for you to accept them",
  },
  document_changed: {
    area: "records",
    what: "HR accepts, adds or removes a document",
    who: "The person",
    email: "never",
    many: "documents on your record changed",
  },
  details_changed: {
    area: "records",
    what: "HR changes someone's contacts or personal details",
    who: "The person",
    email: "never",
    many: "changes to your record were made",
  },
  job_started: {
    area: "records",
    what: "A new job or manager starts, never before its date",
    who: "The person, and the old and new manager",
    email: "never",
    many: "new jobs or managers start today",
  },
  dates_ending: {
    area: "records",
    what: "Probation or a contract ends in 14 days, or ended undecided",
    who: "HR",
    email: "morning",
    isOnHome: true,
  },
  employees_exported: {
    area: "records",
    what: "Employees or leave balances exported to Excel",
    who: "The other admins",
    email: "never",
    many: "exports to Excel were made",
  },

  notice_new: {
    area: "notices",
    what: "New notice, or a changed one that is shown as new",
    who: "Everyone",
    email: "never",
    many: "new notices are on the home page",
  },
  notice_important: {
    area: "notices",
    what: "Notice that HR marked as important",
    who: "Whoever hasn't opened it by the next morning",
    email: "morning",
    many: "important notices wait for you to read them",
  },

  office_sent: {
    area: "office",
    what: "New office request",
    who: "IT, or the manager first for new equipment",
    email: "at_once",
    isFixed: true,
  },
  office_approved: {
    area: "office",
    what: "Manager approved new equipment",
    who: "IT",
    email: "at_once",
    isFixed: true,
  },
  office_moved: {
    area: "office",
    what: "A manager can't answer anymore, so it moves to IT",
    who: "IT",
    email: "morning",
    many: "office requests moved to you",
  },
  office_message: {
    area: "office",
    what: "Message, or a finished request opened again",
    who: "The other side",
    email: "at_once",
    many: "office requests have a new message",
  },
  office_progress: {
    area: "office",
    what: "Work started, or equipment handed over for a request",
    who: "The person who asked",
    email: "never",
    many: "of your office requests moved on",
  },
  office_answered: {
    area: "office",
    what: "Office request done or refused",
    who: "The person who asked",
    email: "at_once",
    many: "of your office requests were answered",
  },
  equipment_recorded: {
    area: "office",
    what: "Equipment recorded as given to or returned by someone",
    who: "That person",
    email: "never",
    many: "changes to your equipment were recorded",
  },
  warranty_ending: {
    area: "office",
    what: "A warranty ends within 30 days",
    who: "IT",
    email: "morning",
    isOnHome: true,
  },

  task_urgent: {
    area: "tasks",
    what: "Urgent task given or handed back",
    who: "Whoever does it, or the whole team",
    email: "at_once",
    isFixed: true,
  },
  task_given: {
    area: "tasks",
    what: "Any other task given",
    who: "Whoever does it, or the whole team",
    email: "morning",
  },
  task_due: {
    area: "tasks",
    what: "Task due today, or late since yesterday",
    who: "Whoever does it",
    email: "morning",
    isOnHome: true,
  },
  task_to_check: {
    area: "tasks",
    what: "Task sent to be checked",
    who: "Whoever gave it",
    email: "morning",
  },
  task_sent_back: {
    area: "tasks",
    what: "Task sent back after the check",
    who: "Whoever does it",
    email: "morning",
  },
  task_named: {
    area: "tasks",
    what: "Someone names you in a comment",
    who: "You",
    email: "morning",
  },
  task_handed_over: {
    area: "tasks",
    what: "Task moved to you because someone left",
    who: "You",
    email: "morning",
  },
  task_news: {
    area: "tasks",
    what: "Other comments, and tasks done, cancelled or reopened",
    who: "Whoever gave, does or follows it",
    email: "never",
    many: "tasks have news",
  },
  project_joined: {
    area: "tasks",
    what: "Added to a project, or made its owner",
    who: "That person",
    email: "never",
    many: "projects have you as a new member",
  },
  project_closed: {
    area: "tasks",
    what: "Project closed or opened again",
    who: "Its members",
    email: "never",
    many: "of your projects were closed or opened again",
  },

  memo_turn: {
    area: "memos",
    what: "It's your turn to sign or approve",
    who: "The next approver",
    email: "at_once",
    isFixed: true,
  },
  memo_returned: {
    area: "memos",
    what: "Memo returned",
    who: "The writer",
    email: "at_once",
    many: "of your memos were returned",
  },
  memo_approved: {
    area: "memos",
    what: "Memo approved by everyone",
    who: "The writer",
    email: "at_once",
    many: "of your memos were approved",
  },
  memo_paper: {
    area: "memos",
    what: "Memo ready to be signed on paper",
    who: "The writer",
    email: "at_once",
    many: "of your memos can be signed on paper",
  },
  memo_complete: {
    area: "memos",
    what: "Signed paper added to a memo",
    who: "Everyone who approved it",
    email: "at_once",
    many: "memos that you approved are complete",
  },
  memo_moved: {
    area: "memos",
    what: "An approver can't answer anymore, or a memo is yours because its writer left",
    who: "The writer, or the new owner",
    email: "morning",
    many: "memos need you to decide",
  },
  memo_comment: {
    area: "memos",
    what: "Someone shares a comment",
    who: "The writer",
    email: "morning",
    many: "of your memos have new comments",
  },
  memo_reply: {
    area: "memos",
    what: "Replies, and comments by others",
    who: "Everyone in the review",
    email: "never",
    many: "memos have new comments",
  },
  memo_signed: {
    area: "memos",
    what: "Someone signed or approved, and others still have to",
    who: "The writer",
    email: "never",
    many: "of your memos have a new signature or approval",
  },
  memo_copy: {
    area: "memos",
    what: "Copy of an approved memo",
    who: "People with a copy",
    email: "never",
    many: "approved memos were shared with you",
  },
  memo_withdrawn: {
    area: "memos",
    what: "Memo taken back or cancelled",
    who: "Whoever had to answer, or approved it",
    email: "never",
    many: "memos were taken back or cancelled",
  },

  still_waiting: {
    area: "system",
    what: "A request or memo waited too long",
    who: "Whoever has to answer, once",
    email: "morning",
    isFixed: true,
    isOnHome: true,
  },
  limit_near: {
    area: "system",
    what: "A free limit passes 70% or 85%",
    who: "Admins, at most once a week",
    email: "morning",
    isFixed: true,
    isOnHome: true,
  },
  backup_missing: {
    area: "system",
    what: "A nightly backup is missing",
    who: "Admins, at most once a week",
    email: "morning",
    isFixed: true,
    isOnHome: true,
  },
  device_silent: {
    area: "system",
    what: "The attendance device stops sending",
    who: "HR and admins, once",
    email: "morning",
    isFixed: true,
    isOnHome: true,
  },
  address_refused: {
    area: "system",
    what: "An email address doesn't accept our emails",
    who: "Admins",
    email: "never",
    many: "email addresses don't accept our emails",
  },
} as const satisfies Record<string, Kind>

export type NewsKind = keyof typeof newsKinds
export const newsKindNames = Object.keys(newsKinds) as NewsKind[]
export const newsKind = (kind: NewsKind): Kind => newsKinds[kind]

/** Shown as a badge. "pending" goes away once someone answered. */
export const newsStatuses = [
  "pending",
  "approved",
  "refused",
  "returned",
  "urgent",
  "done",
  "cancelled",
] as const
export type NewsStatus = (typeof newsStatuses)[number]

export type News = {
  id: number
  kind: NewsKind
  /** Who did it, if it was a person. */
  by: { name: string; code: string | null } | null
  /** Follows the name, such as "asked for leave", or stands alone. */
  text: string
  /** What it is about. It never goes into an email. */
  detail: string | null
  path: string
  status: NewsStatus | null
  at: string
  isNew: boolean
}

export type NewsList = {
  /** All that are new, also those left out of the list. */
  unread: number
  /** The latest first. */
  news: News[]
}

/** What the tray shows at most. */
export const newsInTray = 30
export const daysOfNews = 60

/** What people choose for themselves. */
export type OwnNotifications = {
  answers: boolean
  memos: boolean
  morning: boolean
  followed: boolean
}

/** For admins. */
export type NotificationSettings = {
  /** Only those that differ from the list above. */
  ways: Partial<Record<NewsKind, EmailWay>>
  reminderDays: number
  emailsNotices: boolean
  today: { sent: number; waiting: number; most: number }
  /** Whose address didn't accept an email in the last month. */
  refused: { name: string; code: string | null }[]
}
