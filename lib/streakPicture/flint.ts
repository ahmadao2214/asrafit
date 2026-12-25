/** When the one spark of the time before the first week pops: where a play ends, not at every tap. */

/** A touch this soon after a move ended goes on with the same play. */
const HURRY = 0.6
/** The spark of a play like that waits this long for the next touch. */
const QUIET = 0.35

export class Flint {
  /** Seconds since the spark was struck, for `drawFlint`. Below 0 it still waits. */
  age: number | undefined
  private sinceEnd = Infinity
  private hurried = false

  advance(seconds: number): void {
    this.sinceEnd += seconds
    if (this.age !== undefined) this.age += seconds
  }

  /** A finger comes down, maybe in the `middle` of a move. */
  touch(middle = false): void {
    this.age = undefined
    this.hurried = middle || this.sinceEnd < HURRY
  }

  /** A move is over. `more` of it follows at once, or it was a `big` one, worth its spark now. */
  end({ more = false, big = false } = {}): void {
    this.sinceEnd = 0
    if (!more) this.age = this.hurried && !big ? -QUIET : 0
  }

  clear(): void {
    this.age = undefined
  }
}
