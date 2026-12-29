import { createApp, runDaily, type Bindings } from "./app"
import { deviceInbox } from "./attendance-device"
import { connect } from "./database"
import { answerDevice, isDeviceCall } from "./device-calls"
import { DeviceInbox as Inbox } from "./device-inbox"
import { neonAuth } from "./neon-auth"
import { passOn, Server as BaseServer, serverOf } from "./server"

const openDatabase = ({ DATABASE_URL: url }: Bindings) => {
  if (!url) throw new Error("DATABASE_URL is missing")
  return connect(url)
}

const app = createApp({
  connectAuth: ({ NEON_AUTH_URL: url, AUTH_ORIGIN: origin }) => {
    if (!url || !origin) throw new Error("NEON_AUTH_URL is missing")
    return neonAuth(url, origin)
  },
  openDatabase,
})

export class DeviceInbox extends Inbox {
  protected openDatabase() {
    return openDatabase(this.env)
  }
}

export class Server extends BaseServer {
  protected readonly app = app

  daily() {
    return runDaily(this.env, openDatabase)
  }
}

export { SignInLimit } from "./sign-in-limit"

export default {
  fetch: (request, env, context) =>
    isDeviceCall(request)
      ? answerDevice(request, deviceInbox(env))
      : passOn(request, env, () => app.fetch(request, env, context)),
  scheduled: (_event, { SERVER, VERSION, ...env }) =>
    SERVER && VERSION
      ? serverOf(SERVER, VERSION).daily()
      : runDaily(env, openDatabase),
} satisfies ExportedHandler<Env>
