const minute = 60 * 1000
/** The whole office can be one connection, so this only stops programs. */
export const mostTries = 60

/** Allows a number of tries each minute, counted from the first one. */
export class Tries {
  private startedAt = 0
  private count = 0

  take(now: number): boolean {
    if (now - this.startedAt >= minute) {
      this.startedAt = now
      this.count = 0
    }
    this.count += 1
    return this.count <= mostTries
  }
}
