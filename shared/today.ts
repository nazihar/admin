export const officeTimeZone = "Asia/Dhaka"

/** The office's date, which is not the server's: Dhaka is 6 hours ahead of UTC. */
export function officeToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: officeTimeZone }).format(
    now
  )
}
