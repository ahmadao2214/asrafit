/**
 * The picture's one clock: the move is made once, the fire dies down to its
 * resting shape, and it holds still. Everything is worked out from the time
 * that has passed, so a slow phone drops frames and ends in the same place.
 */
import { clamp, lerp } from '../boardInk'
import { MOVE_FPS, type Move } from './moves'

/** The fire's clock when it rests: the shape everyone sees, moved or not. */
export const REST = 6.2
/** Seconds the fire takes to die down. */
export const SETTLE = 2.4

export interface Moment {
  /** The fire's clock. */
  t: number
  /** Seconds since the move began, for the athlete's hair. */
  clock: number
  /** How strong the fire is, 1 at rest. */
  power: number
  /** A ball: 0 on the floor, 1 where it rests. */
  flown: number
  /** An athlete: the frame of the move. */
  frame: number
  /** Swimming and running: metres travelled, and how fast against an easy pace. */
  distance: number
  speed: number
  /** A tuck: metres above the recorded jump. */
  lift: number
  /** Whether there is a fire to see: a tuck lights it on the way up. */
  lit: boolean
  /** Only while somebody plays with it: where the frame counts even after the fire went out. */
  playing?: boolean
  /** Swimming and running: metres they are ahead of their place, with the course left behind. */
  ahead?: number
  /** A tuck: metres higher and radians further round than it was recorded, frame by frame. */
  air?: (frame: number) => { up: number; turn: number }
  /** Seconds since a move ended. Only one that was made has it. */
  struck?: number
}

/** At rest, before any move is added. */
export const STILL: Moment = {
  t: REST,
  clock: 0,
  power: 1,
  flown: 1,
  frame: 0,
  distance: 0,
  speed: 0,
  lift: 0,
  lit: true,
}

type Part = Omit<Moment, 't' | 'clock'>
interface Film {
  seconds: number
  /** When what is moving gets where it was going. */
  hit: number
  at: (time: number) => Part
}

/** A burst of fire that dies away from `at`. */
const burst = (size: number, since: number) =>
  1 + 1.4 * (1 - Math.exp(-0.55 * size * Math.exp(-2.7 * since)))

const BALL: Film = {
  seconds: 1.05,
  hit: 0.5,
  at: (time) => ({
    ...STILL,
    flown: 1 - (1 - clamp(time / 0.62)) ** 3.2,
    power: lerp(1.4, 1, clamp((time - 0.5) / 0.5)),
  }),
}

/** The tuck's frames against the clock: down quickly, up, over, and a beat on landing. */
const TUCK_KEYS = [
  [0, 0],
  [0.32, 12],
  [0.55, 19],
  [1.28, 40],
  [1.31, 41],
  [1.34, 41],
  [1.77, 54],
] as const
export const TUCK_OFF = 19
export const TUCK_ON = 40
/** Standing again. */
export const TUCK_END = 54
/** The tuck goes this many metres higher than it was recorded. */
const TUCK_LIFT = 0.1

function tuckFrame(time: number): number {
  for (let i = 1; i < TUCK_KEYS.length; i++) {
    const [from, a] = TUCK_KEYS[i - 1]
    const [to, b] = TUCK_KEYS[i]
    if (time <= to) return lerp(a, b, (time - from) / (to - from))
  }
  return TUCK_KEYS[TUCK_KEYS.length - 1][1]
}

const TUCK: Film = {
  // Half a second standing, like a strike, while the landing's flare dies down
  seconds: 2.27,
  hit: 1.31,
  at: (time) => {
    const frame = tuckFrame(time)
    const air = clamp((frame - TUCK_OFF) / (TUCK_ON - TUCK_OFF))
    return {
      ...STILL,
      frame,
      lift: TUCK_LIFT * 4 * air * (1 - air),
      lit: frame >= TUCK_OFF,
      power: time > 1.31 ? burst(1.1, time - 1.31) : 1,
    }
  },
}

function filmOf(move: Move | null): Film {
  if (!move) return BALL
  if (move.kind === 'tuck') return TUCK
  if (move.kind === 'strike') {
    const lead = 0.12
    const hit = lead + move.last / MOVE_FPS
    return {
      seconds: hit + 0.5,
      hit,
      at: (time) => ({
        ...STILL,
        frame: clamp((time - lead) * MOVE_FPS, 0, move.last),
        power: time >= hit ? lerp(1.5, 1, clamp((time - hit) / 0.5)) : 1,
      }),
    }
  }
  // Whole times round, so it ends in the pose it began in
  const rounds = move.water ? 2 : 4
  const seconds = 2.6
  const distance = rounds * move.metres
  const pace = move.metres / move.seconds
  return {
    seconds,
    // The last of it is too slow to see
    hit: seconds - 0.3,
    at: (time) => {
      const left = 1 - clamp(time / seconds)
      return {
        ...STILL,
        distance: distance * (1 - left ** 2.1),
        speed: ((distance * 2.1 * left ** 1.1) / seconds / pace) * (1 - Math.exp(-14 * time)),
        power: burst(0.5, time),
      }
    },
  }
}

export class StreakPlay {
  private readonly film: Film
  /** The part of the pictures that never moves. */
  private readonly rest: Moment
  private time = 0
  private clock = 0
  private playing: boolean
  private done: boolean

  /** Without `moves` it starts at rest and stays there. */
  constructor(move: Move | null, moves: boolean) {
    this.film = filmOf(move)
    this.rest = move?.kind === 'strike' ? { ...STILL, frame: move.last } : STILL
    this.playing = moves
    this.done = !moves
  }

  /** The athlete or the ball is moving, not only the fire. */
  get moving(): boolean {
    return this.playing
  }

  /** Nothing will change again. */
  get still(): boolean {
    return this.done
  }

  get moment(): Moment {
    const { clock } = this
    if (this.done) return { ...this.rest, clock }
    const struck = clock >= this.film.hit ? clock - this.film.hit : undefined
    if (this.playing) {
      return {
        ...this.film.at(this.time),
        clock,
        struck,
        t: REST - SETTLE - (this.film.seconds - this.time),
      }
    }
    // The fire slows as it dies down
    const left = 1 - clamp(this.time / SETTLE)
    return { ...this.rest, clock, struck, t: REST - SETTLE * left * left }
  }

  /** Goes to where it rests. */
  finish(): void {
    this.playing = false
    this.done = true
  }

  /** Moves the clock on by `seconds`. */
  advance(seconds: number): void {
    if (this.done) return
    this.time += seconds
    this.clock += seconds
    if (this.playing && this.time >= this.film.seconds) {
      this.time -= this.film.seconds
      this.playing = false
    }
    if (!this.playing && this.time >= SETTLE) this.done = true
  }
}
