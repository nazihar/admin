/** The most punches in one request. The browser sends a longer file in parts. */
export const mostPunches = 1000

/** The number on the device, and the office's time, "2026-01-04 08:59:12". */
export type Punch = [deviceNumber: string, at: string]

export type PunchesAdded = {
  /** Punches that were not saved before. */
  added: number
}

/** Numbers in saved punches that no employee has. */
export type UnknownNumbers = {
  numbers: { deviceNumber: string; punches: number; lastOn: string }[]
  /** People who have no number yet, and whom this person may change. */
  people: { code: string; fullName: string }[]
}

/** Devices and their files don't agree on zeros in front of a number. */
export const plainDeviceNumber = (text: string) =>
  text.trim().replace(/^0+(?=.)/, "")

/** Refuses dates that don't exist, such as 31 February. */
export function isRealTime(at: string) {
  const moment = new Date(`${at.replace(" ", "T")}Z`)
  return (
    !Number.isNaN(moment.getTime()) &&
    moment.toISOString().slice(0, 19).replace("T", " ") === at
  )
}
