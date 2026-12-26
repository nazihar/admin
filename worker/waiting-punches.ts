import type { Punch } from "../shared/punches"
import type { Database } from "./database"
import { addDevicePunches } from "./punches"

/** What a device sent in one call. The list of punches is JSON. */
export type WaitingPunches = { id: number; punches: string }

export type PunchInbox = {
  waiting: () => WaitingPunches[] | Promise<WaitingPunches[]>
  forget: (lastId: number) => void | Promise<void>
}

/**
 * Copies punches from the inbox to the database, and only then forgets them.
 * Doing it twice changes nothing. Answers whether everything was copied.
 */
export async function moveWaiting(
  inbox: PunchInbox,
  db: Database,
  mostRounds: number
): Promise<boolean> {
  for (let round = 0; round < mostRounds; round++) {
    const parts = await inbox.waiting()
    if (parts.length === 0) return true
    await addDevicePunches(
      db,
      parts.flatMap(({ punches }) => JSON.parse(punches) as Punch[])
    )
    await inbox.forget(parts[parts.length - 1].id)
  }
  return (await inbox.waiting()).length === 0
}
