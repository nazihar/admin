export const officeTimeZone = "Asia/Dhaka"

/** The office's date, which is not the server's: Dhaka is 6 hours ahead of UTC. */
export function officeToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: officeTimeZone }).format(
    now
  )
}

/** The office's date and time, such as "2026-01-04 08:59:12". */
export const officeTime = (moment: Date) =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: officeTimeZone,
    dateStyle: "short",
    timeStyle: "medium",
  }).format(moment)
