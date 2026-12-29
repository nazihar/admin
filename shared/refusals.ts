/** Why the server refused something, in codes that screens turn into words. */
export const refusalStatus = {
  not_signed_in: 401,
  not_allowed: 403,
  not_found: 404,
  invalid: 422,
  reason_needed: 422,
  nothing_changed: 409,
  already_pending: 409,
  already_decided: 409,
  record_changed: 409,
  number_taken: 409,
  email_taken: 409,
  login_exists: 409,
  date_conflict: 409,
  name_taken: 409,
  not_enough_days: 409,
  already_away: 409,
  no_working_days: 422,
  has_history: 409,
  already_added: 409,
  too_many_files: 409,
  storage_full: 409,
  wrong_password: 401,
  wrong_code: 422,
  /** An admin on a new device, who just got an email. */
  code_needed: 401,
  password_too_short: 422,
  /** The code could not be emailed, so nobody should wait for it. */
  code_not_sent: 422,
  /** The sign-in service takes no more for some seconds. Nobody typed wrong. */
  busy: 429,
  too_many_tries: 429,
} as const
export type RefusalCode = keyof typeof refusalStatus

export type RefusalBody = {
  error: RefusalCode
  /** For "invalid": the names of the fields that need attention. */
  fields?: string[]
}
