import type { PersonLink } from "./employees"
import type { LeaveDates } from "./leave-days"
import type { Holiday } from "./leave-settings"

export type Away = LeaveDates & {
  requestId: string
  employee: PersonLink
  /** Only for the person, their manager and HR. Colleagues see "away". */
  typeName: string | null
  /** Only their manager and HR see leave that isn't approved yet. */
  isWaiting: boolean
}

export type LeaveMonth = {
  /** By first day. */
  away: Away[]
  holidays: Holiday[]
}
