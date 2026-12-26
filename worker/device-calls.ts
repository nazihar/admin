/** What a device says in one call. See docs/attendance-device.md. */
export type DeviceCall = {
  /** From the address. Empty if the device left it out. */
  key: string
  serial: string
  /** The device asks for its settings, sends punches, or anything else. */
  kind: "settings" | "punches" | "other"
  /** Where the device is in its list of punches. */
  stamp: string | null
  /** Only for punches. */
  body: string
}

export type DeviceAnswer = { status: 200 | 403; text: string }

/** Far more than a device sends at once. */
const mostBytes = 1024 * 1024

/** The parts of the protocol that a time clock uses, after "/iclock/". */
const known = ["cdata", "getrequest", "devicecmd", "ping", "registry", "fdata"]

const address = /^(?:\/d\/([^/]*))?\/iclock\/([a-z]+)(?:\.aspx)?\/?$/

/** Reads no more than a device would send, whatever the caller claims. */
async function readBody(request: Request): Promise<string | null> {
  if (!request.body) return ""
  const decoder = new TextDecoder()
  let text = ""
  let size = 0
  for await (const part of request.body as AsyncIterable<Uint8Array>) {
    size += part.length
    if (size > mostBytes) return null
    text += decoder.decode(part, { stream: true })
  }
  return text + decoder.decode()
}

/** Calls of an attendance device don't start with /api and have no sign-in. */
export const isDeviceCall = (request: Request) =>
  /^\/+(d|iclock)\//.test(new URL(request.url).pathname)

const answer = (text: string, status = 200) =>
  new Response(text, {
    status,
    headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" },
  })

/**
 * Answers an attendance device. The database is never asked, because the
 * device calls all day and would keep it awake.
 */
export async function answerDevice(
  request: Request,
  inbox: { receive: (call: DeviceCall) => Promise<DeviceAnswer> } | null
): Promise<Response> {
  const url = new URL(request.url)
  const [, key = "", action] =
    address.exec(url.pathname.replace(/\/{2,}/g, "/")) ?? []
  const serial = url.searchParams.get("SN") ?? ""
  if (
    !inbox ||
    !known.includes(action) ||
    !["GET", "POST"].includes(request.method) ||
    !/^[0-9A-Za-z_-]{1,64}$/.test(serial)
  ) {
    return answer("Not found", 404)
  }

  const isPost = request.method === "POST"
  const table = url.searchParams.get("table")?.toUpperCase()
  const isPunches = isPost && action === "cdata" && table === "ATTLOG"
  // Names, faces and fingerprints are never read, let alone saved. Nor is
  // anything from someone who can't have the right address.
  const canRead = isPunches && /^\d{12}$/.test(key)
  const body = canRead ? await readBody(request) : ""
  if (body === null) return answer("Too large", 413)

  const stamp = url.searchParams.get("Stamp")
  const { status, text } = await inbox.receive({
    key,
    serial,
    kind: isPunches
      ? "punches"
      : !isPost && action === "cdata"
        ? "settings"
        : "other",
    stamp: stamp && /^\d{1,20}$/.test(stamp) ? stamp : null,
    body,
  })
  return answer(text, status)
}

/** Asks for punches only, at once, and for a call every minute otherwise. */
export const deviceSettings = (serial: string, stamp: string) =>
  [
    `GET OPTION FROM: ${serial}`,
    // Older and newer devices have different names for the same thing.
    `Stamp=${stamp}`,
    `ATTLOGStamp=${stamp}`,
    "OpStamp=9999",
    "OPERLOGStamp=9999",
    "ATTPHOTOStamp=9999",
    "ErrorDelay=60",
    "Delay=60",
    "TransTimes=00:00;12:00",
    "TransInterval=1",
    // The first is for punches. The others are photos, people, fingerprints
    // and faces.
    "TransFlag=1000000000",
    // Dhaka. The device sets its clock with it.
    "TimeZone=6",
    "Realtime=1",
    "Encrypt=0",
    "",
  ].join("\n")
