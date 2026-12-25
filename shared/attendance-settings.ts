/** Working times that hold from a day until the next entry starts. */
export type ShiftTimes = {
  effectiveFrom: string
  /** Such as "09:00". */
  startsAt: string
  endsAt: string
  /** Someone who comes this many minutes after the start is not late yet. */
  graceMinutes: number
  /** Fewer hours than this on a working day count as half a day. */
  fullDayHours: number
}

export type Shift = {
  id: string
  name: string
  active: boolean
  /** Newest first. The oldest one also counts for the days before it. */
  times: ShiftTimes[]
}

export type AttendanceSettings = {
  shifts: Shift[]
  /** For everyone who has no shift of their own. */
  usualShiftId: string
  /** Earlier days are not judged. */
  startsOn: string
}

/** What HR sets for one person. */
export type AttendanceSetup = {
  /** The person's number on the attendance device. */
  deviceNumber: string | null
  /** Newest first. Empty for someone who always has the usual shift. */
  shifts: { effectiveFrom: string; shiftId: string; name: string }[]
  usualShift: string
  /** Newest first. Without an entry on a day, they use the device. */
  deviceUse: { effectiveFrom: string; usesDevice: boolean }[]
}

/** The entry that holds on a day, from a list with the newest first. */
export const entryOn = <T extends { effectiveFrom: string }>(
  entries: readonly T[],
  date: string
): T | undefined => entries.find(({ effectiveFrom }) => effectiveFrom <= date)

/** The times of a shift on a day. A shift always has at least one entry. */
export const timesOn = ({ times }: Pick<Shift, "times">, date: string) =>
  entryOn(times, date) ?? times[times.length - 1]
