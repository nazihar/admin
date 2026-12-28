import { z } from "zod"

import { activityLog } from "../db/schema"
import type { DeviceConnection } from "../shared/attendance-device"
import { requireHrOrAdmin, type Actor } from "./actor"
import type { Bindings } from "./app"
import type { Database } from "./database"
import type { DeviceAnswer, DeviceCall } from "./device-calls"
import { parseInput } from "./input"
import { Refusal } from "./refusal"
import type { PunchInbox } from "./waiting-punches"

/** What worker/device-inbox.ts offers to the rest of the server. */
type Inbox = PunchInbox & {
  receive: (call: DeviceCall) => Promise<DeviceAnswer>
  connection: () => Promise<DeviceConnection>
  replaceKey: (old: string | null) => Promise<boolean>
  sendAgain: () => Promise<void>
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

/**
 * For Home, which also works without it. On the test site, made-up punches
 * count as coming from a device until a real one calls.
 */
export async function connectionOf(
  env: Bindings
): Promise<Pick<DeviceConnection, "devices"> | null> {
  const connection = await deviceInbox(env)
    ?.connection()
    .catch((error: Error) => {
      console.error("The device could not be checked", { name: error.name })
      return null
    })
  if (env.SAMPLE_DEVICE !== "on" || connection?.devices.length) {
    return connection ?? null
  }
  const now = new Date().toISOString()
  return {
    devices: [
      { serial: "Sample", seenAt: now, punchedAt: now, problemAt: null },
    ],
  }
}

const replacement = z.strictObject({
  /** The address that this person saw. Empty if there was none. */
  oldKey: z.string().nullable(),
})

/** Makes the address for the device, or another one instead of it. */
export async function replaceDeviceAddress(
  db: Database,
  actor: Actor,
  inbox: Inbox | null,
  input: unknown
): Promise<void> {
  requireHrOrAdmin(actor)
  if (!inbox) throw new Refusal("not_found")
  const { oldKey } = parseInput(replacement, input)
  if (!(await inbox.replaceKey(oldKey))) return
  await db.insert(activityLog).values({
    actorId: actor.userId,
    action: "device.address_changed",
    details: {},
  })
}
