import type { RefusalCode } from "../shared/refusals"

/** A refusal the person can be told about. Anything else is a server error. */
export class Refusal extends Error {
  readonly code: RefusalCode
  readonly fields: string[]

  constructor(code: RefusalCode, fields: string[] = []) {
    super(code)
    this.name = "Refusal"
    this.code = code
    this.fields = fields
  }
}
