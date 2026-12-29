export const officeTimeZone = "Asia/Dhaka"

// Kept, because making one takes longer than using it many times.
const dateFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: officeTimeZone,
})
const timeFormat = new Intl.DateTimeFormat("sv-SE", {
  timeZone: officeTimeZone,
  dateStyle: "short",
  timeStyle: "medium",
})

/** The office's date, which is not the server's: Dhaka is 6 hours ahead of UTC. */
export const officeToday = (now = new Date()): string => dateFormat.format(now)

/** The office's date and time, such as "2026-01-04 08:59:12". */
export const officeTime = (moment: Date) => timeFormat.format(moment)

/** When the office's day of a moment began. */
export const startOfOfficeDay = (moment: Date) =>
  new Date(`${officeToday(moment)}T00:00:00+06:00`)
