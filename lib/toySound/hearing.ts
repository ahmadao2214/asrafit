import { voicesOf, type Sound, type Voice } from './sounds'

/** Slower than this, in metres a second, things only settle against each other. */
const SILENT_BELOW = 0.35
/** At this speed a hit is as hard as it gets. */
const HARDEST = 4
/** After the finger lifts, what it set going is heard for this long. */
export const HEARD_MS = 5000
/** The same sound again sooner than this is one sound. */
const APART_MS = 55
/** How many of one sound may follow each other at once, and how soon another may. */
const BURST = 4
const REFILL_MS = 130
/** The most that starts within `TOGETHER_MS`, whatever it is. */
const MOST_TOGETHER = 4
const TOGETHER_MS = 70
/** A touch this soon after the last one is part of the same run of touches. */
const RUN_MS = 900
/** Each touch in a run is this many semitones higher, for so many touches. */
const CLIMB = 2
const HIGHEST_STEP = 5

interface Heard {
  at: number
  /** How many more may follow now. */
  left: number
}

/**
 * Decides what a toy's hits sound like, and which are heard at all: only what a finger set going,
 * and never so many that a rolling ball rattles. Times are the scene's own, in milliseconds.
 */
export class Hearing {
  private touchedAt = -Infinity
  private held = false
  private step = 0
  private last = new Map<Sound, Heard>()
  private starts: number[] = []
  private seed = 1

  /** A finger comes down. Quick ones after each other climb in pitch. */
  touch(now: number) {
    this.step = now - this.touchedAt < RUN_MS ? Math.min(HIGHEST_STEP, this.step + 1) : 0
    this.touchedAt = now
    this.held = true
  }
  lift(now: number) {
    this.touchedAt = now
    this.held = false
  }
  /** Nothing more is heard until the next touch. */
  hush() {
    this.touchedAt = -Infinity
    this.held = false
    this.step = 0
  }

  /** What to play for a hit, or null for nothing. `speed` is in metres a second. */
  hit(sound: Sound, speed: number, size: number, now: number): Voice[] | null {
    if (!(speed >= SILENT_BELOW)) return null
    if (!this.held && now - this.touchedAt > HEARD_MS) return null
    this.starts = this.starts.filter((at) => now - at < TOGETHER_MS)
    if (this.starts.length >= MOST_TOGETHER) return null

    const before = this.last.get(sound)
    const since = before ? now - before.at : Infinity
    if (since < APART_MS) return null
    const left = Math.min(BURST, (before?.left ?? BURST) + since / REFILL_MS)
    if (left < 1) return null
    this.last.set(sound, { at: now, left: left - 1 })
    this.starts.push(now)

    // Never quite the same twice, or repeats sound like a machine
    this.seed = (this.seed * 16807) % 2147483647
    const wobble = 1 + (this.seed / 2147483647 - 0.5) * 0.07
    // What follows closely is quieter, so a ball that settles fades
    const fresh = Math.min(1, 0.55 + since / 600)
    return voicesOf(sound, {
      strength: Math.sqrt(Math.min(1, speed / HARDEST)) * fresh,
      size,
      pitch: 2 ** ((this.step * CLIMB) / 12) * wobble,
    })
  }
}
