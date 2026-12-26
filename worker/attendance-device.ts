import { activityLog } from "../db/schema"
import type { DeviceConnection } from "../shared/attendance-device"
import { requireHrOrAdmin, type Actor } from "./actor"
import type { Bindings } from "./app"
import type { Database } from "./database"
import type { DeviceAnswer, DeviceCall } from "./device-calls"
import { Refusal } from "./refusal"
import type { PunchInbox } from "./waiting-punches"

/** What worker/device-inbox.ts offers to the rest of the server. */
type Inbox = PunchInbox & {
  receive: (call: DeviceCall) => Promise<DeviceAnswer>
  connection: () => Promise<DeviceConnection>
  replaceKey: () => Promise<void>
}

export type Inboxes = {
  idFromName(name: string): unknown
  get(id: unknown, options: { locationHint: "apac" }): Inbox
}

/** The one inbox of this site, or nothing in tests without Cloudflare. */
export const deviceInbox = ({ DEVICE_INBOX: inboxes }: Bindings) =>
  inboxes?.get(inboxes.idFromName("office"), { locationHint: "apac" }) ?? null

export async function getDeviceConnection(
  actor: Actor,
  inbox: Inbox | null
): Promise<DeviceConnection> {
  requireHrOrAdmin(actor)
  if (!inbox) throw new Refusal("not_found")
  return inbox.connection()
}

/** Makes the address for the device, or another one instead of it. */
export async function replaceDeviceAddress(
  db: Database,
  actor: Actor,
  inbox: Inbox | null
): Promise<void> {
  requireHrOrAdmin(actor)
  if (!inbox) throw new Refusal("not_found")
  await db.insert(activityLog).values({
    actorId: actor.userId,
    action: "device.address_changed",
    details: {},
  })
  await inbox.replaceKey()
}
