import { DurableObject } from "cloudflare:workers"

import { Tries } from "./tries"

/**
 * Counts what one internet connection asks before anyone is signed in. There is
 * one for each connection, so all its requests meet here. It writes nothing
 * down, and forgets everything soon after the last request.
 */
export class SignInLimit extends DurableObject<Env> {
  private readonly tries = new Tries()

  take(): boolean {
    return this.tries.take(Date.now())
  }
}
