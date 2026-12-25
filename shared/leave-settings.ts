/**
 * How a leave type gives days. "yearly" gives the same number each calendar
 * year. "earned" gives days on each work anniversary, for the days worked in
 * the year before. "none" has no balance, so each request is judged by itself.
 */
export const leaveGrants = ["yearly", "earned", "none"] as const
export type LeaveGrant = (typeof leaveGrants)[number]

export type LeaveType = {
  id: string
  name: string
  grant: LeaveGrant
  /** For "yearly" only. */
  daysPerYear: number | null
  /** For "earned" only: how many worked days earn one day of leave. */
  workDaysPerDay: number | null
  /** For "earned" only: the balance never grows past this. */
  mostDays: number | null
  /** For "yearly" only: new people get days for the months left in the year. */
  partFirstYear: boolean
  /** Weekends and holidays inside the leave also use up days. */
  countsDaysOff: boolean
  /** Shown to the person asking, such as which paper HR needs. */
  instructions: string | null
  active: boolean
}

export type Holiday = { date: string; name: string }

export type LeaveSettings = {
  types: LeaveType[]
  /** Oldest first. */
  holidays: Holiday[]
  /** 0 is Sunday and 6 is Saturday. */
  weekend: number[]
  /** Leave is earned from this day on. Older days are opening balances. */
  startsOn: string
}
