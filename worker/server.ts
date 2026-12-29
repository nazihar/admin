import { DurableObject } from "cloudflare:workers"

type App = {
  fetch: (
    request: Request,
    env: Env,
    context: ExecutionContext
  ) => Response | Promise<Response>
}

/**
 * Runs the app. Cloudflare's free plan gives an ordinary request 10 ms of
 * computing time, which is too little for ours, and 30 seconds here. There is
 * one for the whole site, so it stays warmed up, and it can't use up the free
 * running time by itself. It keeps nothing between requests.
 */
export abstract class Server extends DurableObject<Env> {
  protected abstract readonly app: App

  override fetch(request: Request) {
    // All that the app uses of it.
    const context = {
      waitUntil: (work: Promise<unknown>) => this.ctx.waitUntil(work),
    } as ExecutionContext
    return this.app.fetch(request, this.env, context)
  }
}

/** Anything that answers requests, such as the Server of this site. */
type Answers = { fetch: (request: Request) => Promise<Response> }

export type Servers<Answering extends Answers = Answers> = {
  idFromName(name: string): unknown
  get(id: unknown, options: { locationHint: "apac-se" }): Answering
}

/**
 * Next to the database in Singapore. Each published version has its own, so the
 * one before it can finish what it is doing.
 */
export const serverOf = <Answering extends Answers>(
  servers: Servers<Answering>,
  version: { id: string }
) => servers.get(servers.idFromName(version.id), { locationHint: "apac-se" })

/**
 * Passes a request on to the Server, on a site that has one. If that can't be
 * reached, such as when its free running time is used up, the request is
 * answered right here. Only when it changes nothing, because a change could
 * already be saved.
 */
export async function passOn(
  request: Request,
  { SERVER, VERSION }: { SERVER?: Servers; VERSION?: { id: string } },
  answerHere: () => Response | Promise<Response>
): Promise<Response> {
  if (!SERVER || !VERSION) return answerHere()
  try {
    return await serverOf(SERVER, VERSION).fetch(request)
  } catch (error) {
    console.error("The server could not be reached", {
      name: (error as Error).name,
    })
    if (request.method !== "GET" && request.method !== "HEAD") throw error
    return answerHere()
  }
}
