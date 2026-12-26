/** A device that sends its punches by itself. */
export type AttendanceDevice = {
  serial: string
  /** When it last contacted the tool. It does so about once a minute. */
  seenAt: string
  /** When it last sent punches. */
  punchedAt: string | null
  /** When it last sent a punch with an unreadable time or one still to come. */
  problemAt: string | null
}

export type DeviceConnection = {
  /** Part of the address that is typed into the device. Empty until made. */
  key: string | null
  devices: AttendanceDevice[]
  /** When a device last called with a wrong address. */
  refusedAt: string | null
}

export const devicePath = (key: string) => `/d/${key}`

/** Without a call for this long, a device counts as not connected. */
const minutesUntilSilent = 30

export const isSilent = ({ seenAt }: AttendanceDevice, now = Date.now()) =>
  now - Date.parse(seenAt) > minutesUntilSilent * 60 * 1000
