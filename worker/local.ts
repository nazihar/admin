import { parse } from "hono/utils/cookie"

import { createApp, type Bindings } from "./app"
import { deviceInbox } from "./attendance-device"
import type { AuthService, SignedIn } from "./auth-service"
import { connect } from "./database"
import { answerDevice, isDeviceCall } from "./device-calls"
import type { FileStore } from "./file-store"
import { passOn, Server as BaseServer } from "./server"
import { DeviceInbox as Inbox } from "./device-inbox"

const localHosts = ["localhost", "127.0.0.1"]
const samplePassword = "made-up password"
const sampleCode = "123456"

/** person3@example.com is sample-3. */
function samplePerson(email: string): SignedIn {
  const id = email.replace(/^person(\d+)@.*$/, "sample-$1")
  return { id, email, emailVerified: true, signedInAt: new Date() }
}

/** Accepts one made-up password and code for everyone. Saves nothing. */
const sampleAuth: AuthService = {
  createAccount: () => Promise.resolve(),
  sendCode: () => Promise.resolve(),
  setPassword: (_email, code) => Promise.resolve(code === sampleCode),
  signIn: (email, password) => {
    const person = samplePerson(email)
    const isRight = password === samplePassword
    return Promise.resolve(isRight ? { token: person.id, person } : null)
  },
  find: (id) => Promise.resolve({ id, signedInAt: new Date() }),
  signOut: () => Promise.resolve(),
  signOutElsewhere: () => Promise.resolve(),
}

const openDatabase = ({ DATABASE_URL: url = "" }: Bindings) => {
  if (!URL.canParse(url) || !localHosts.includes(new URL(url).hostname)) {
    throw new Error("The local app needs a local database")
  }
  return connect(url)
}

/** Files are kept in memory, at an address of the local app itself. */
const localFiles = new Map<string, ArrayBuffer>()
const localFilesPath = "/api/local-files/"
const fileStore: FileStore = {
  uploadAddress: (id) => Promise.resolve(localFilesPath + id),
  openAddress: (id) => Promise.resolve(localFilesPath + id),
  sizeOf: (id) => Promise.resolve(localFiles.get(id)?.byteLength ?? null),
  read: (id) => {
    const file = localFiles.get(id)
    return file ? Promise.resolve(file) : Promise.reject(new Error("No file"))
  },
  write: (id, { buffer }) => Promise.resolve(void localFiles.set(id, buffer)),
  remove: (id) => Promise.resolve(void localFiles.delete(id)),
}

async function answerFile(request: Request, id: string): Promise<Response> {
  if (request.method === "PUT") {
    localFiles.set(id, await request.arrayBuffer())
    return new Response(null, { status: 200 })
  }
  const file = localFiles.get(id)
  return new Response(file, { status: file ? 200 : 404 })
}

// Used by wrangler.local.jsonc only, never published. Anyone can claim to be
// anyone here, so it works only with a database on this machine.
const app = createApp({
  connectAuth: () => sampleAuth,
  /** The "sample-person" cookie chooses who is signed in. HR is the default. */
  identify: (request) => {
    const cookies = parse(request.headers.get("Cookie") ?? "")
    const id =
      cookies["__Host-session"] ?? cookies["sample-person"] ?? "sample-1"
    return sampleAuth.find(id)
  },
  openDatabase,
  emailCode: () => Promise.resolve(),
  makeCode: () => "123456",
  fileStore,
})

export class DeviceInbox extends Inbox {
  protected openDatabase() {
    return openDatabase(this.env)
  }
}

export class Server extends BaseServer {
  protected readonly app = app
}

export default {
  fetch: (request, env, context) => {
    if (isDeviceCall(request)) return answerDevice(request, deviceInbox(env))
    const [, fileId] = new URL(request.url).pathname.split(localFilesPath)
    return fileId
      ? answerFile(request, fileId)
      : passOn(request, env.SERVER, () => app.fetch(request, env, context))
  },
} satisfies ExportedHandler<Env>
