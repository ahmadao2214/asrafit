/**
 * How the Bump plays: the coach's fist waits, the athlete's comes up and hits
 * it, and chalk flies. A tap bumps again, a finger wipes the chalk. Knows
 * nothing about how it is drawn.
 */
import { ARM_ANGLE } from './art'
import { ChalkDust } from './dust'

/**
 * - `waiting`: the coach holds a fist out.
 * - `swinging`: the athlete's fist is on its way.
 * - `met`: they hit. It rests here.
 * - `pulling`: a tap drew them apart, to swing again.
 */
export type BumpStep = 'waiting' | 'swinging' | 'met' | 'pulling'

/** Seconds each step takes. `met` lasts until a tap. */
const WAIT = 1.7
const SWING = 0.42
const PULL = 0.2
/** A second swing starts partway in: the fists are already close. */
const SHORT_SWING_FROM = 0.12
/** How far back a tap draws the athlete's fist, as a share of the first swing. */
const SHORT_PULL = 0.34
/** Too soon after a hit for a tap to count. */
const TAP_AGAIN_AFTER = 0.28
/** The fists have stopped shaking by now. */
const RESTS_AFTER = 2
/** The moment Reduce Motion shows: everything landed, chalk still in the air. */
const STILL_AFTER = 1.6

/** The room the drawing was made in: a phone's width, and its height above the words. */
const DESIGN = { width: 390, height: 610 }
/** Where the fists meet, down that room. */
const MEET_AT = 0.455
/** How far left of the fists the athlete's arm is once it is as low as the words. */
const ARM_CLEARS = 236
const COACH_AWAY = 330
const ATHLETE_AWAY = 420
const COACH_HOVERS = 0.2
/** A finger clears chalk this far around it, in the drawing's units. */
const WIPE_RADIUS = 52
/** A finger that moved less than this tapped. */
const TAP_SLOP = 9

export type BumpPart = 'burst' | 'coach' | 'athlete' | 'knuckles'

/** Where a part's zero point goes on screen, how it is turned, then stretched. */
export interface Placement {
  part: BumpPart
  x: number
  y: number
  angle: number
  scaleX: number
  scaleY: number
}

const unit = (t: number) => Math.max(0, Math.min(1, t))
const easeOut = (t: number) => 1 - (1 - unit(t)) ** 3
const easeIn = (t: number) => unit(t) ** 2

/** The screen's width, the height above the words, and where the words start. */
export interface BumpRoom {
  width: number
  height: number
  wordsLeft: number
}

/** How big the drawing is: it fills a phone's width and never outgrows a short window. */
export function bumpScale({ width, height }: BumpRoom): number {
  return Math.min(width / DESIGN.width, height / DESIGN.height)
}

/**
 * Where the fists meet. The middle, unless the window is so wide or short that
 * the athlete's arm would run behind the words: then left, until it clears them.
 */
export function bumpCenter(room: BumpRoom): { x: number; y: number } {
  return {
    x: Math.min(room.width / 2, room.wordsLeft + ARM_CLEARS * bumpScale(room)),
    y: room.height * MEET_AT,
  }
}

interface Touch {
  id: number
  x: number
  y: number
  startX: number
  startY: number
  at: number
  moved: number
}

export class BumpPlay {
  readonly dust: ChalkDust
  private step: BumpStep = 'waiting'
  /** Seconds into the step. */
  private time = 0
  /** How far back this swing starts. */
  private pull = 1
  /** Where the coach's fist was when it did. */
  private hover = COACH_HOVERS
  private hits = 0
  private touch: Touch | null = null
  /** The room it is drawn in, on its way to `target` when words appear below. */
  private room: BumpRoom
  private target: BumpRoom

  constructor(
    room: BumpRoom,
    grains: number,
    private readonly onHit: () => void = () => {}
  ) {
    this.room = this.target = room
    this.dust = new ChalkDust(grains)
  }

  get current(): BumpStep {
    return this.step
  }

  /** Chalk on the athlete's knuckles builds up over the first two bumps. */
  get knuckleChalk(): number {
    return this.hits === 0 ? 0 : this.hits === 1 ? 0.6 : 1
  }

  get scale() {
    return bumpScale(this.room)
  }

  private get center() {
    return bumpCenter(this.room)
  }

  private go(step: BumpStep, time = 0) {
    this.step = step
    this.time = time
  }

  private swing(from = 0) {
    this.hover = this.step === 'waiting' ? this.coachWaits() : COACH_HOVERS
    this.go('swinging', from)
  }

  /** How far off the coach's fist is while it waits: it comes in, then sways a little. */
  private coachWaits() {
    const { time } = this
    const sway = 0.012 * Math.sin((time - WAIT) * 5)
    return COACH_HOVERS + sway + (1 - COACH_HOVERS) * (1 - easeOut(time / 0.45))
  }

  private land() {
    this.hits++
    const { x, y } = this.center
    this.dust.burst(x, y, ARM_ANGLE + Math.PI / 2, this.scale)
  }

  /** Moves on by `dt` seconds. False once nothing would look different in the next frame. */
  advance(dt: number): boolean {
    this.time += dt
    if (this.step === 'waiting' && this.time >= WAIT) this.swing()
    else if (this.step === 'swinging' && this.time >= SWING) {
      this.go('met')
      this.land()
      this.onHit()
    } else if (this.step === 'pulling' && this.time >= PULL) {
      this.swing(SHORT_SWING_FROM)
    }
    const gap = this.target.height - this.room.height
    if (gap) {
      const height = Math.abs(gap) < 0.5 ? gap : gap * (1 - Math.exp(-dt * 14))
      this.fit({ ...this.room, height: this.room.height + height })
    }
    const dusty = this.dust.step(dt)
    return (
      dusty ||
      this.step !== 'met' ||
      this.time < RESTS_AFTER ||
      this.room.height !== this.target.height
    )
  }

  /** Jumps to the finished picture, for Reduce Motion. No hit is felt. */
  finish() {
    this.fit(this.target)
    if (this.step === 'met' && this.time >= STILL_AFTER) return
    if (this.step !== 'met') {
      this.go('met')
      this.land()
    }
    while (this.time < STILL_AFTER) {
      this.time += 1 / 30
      this.dust.step(1 / 30)
    }
  }

  /** Words that appear below make it move up a little; a turned phone starts from its new size. */
  resize(room: BumpRoom) {
    this.target = room
    if (room.width !== this.room.width || room.wordsLeft !== this.room.wordsLeft) this.fit(room)
  }

  private fit(room: BumpRoom) {
    const before = this.center
    this.room = room.height === this.target.height ? this.target : room
    this.dust.shift(this.center.x - before.x, this.center.y - before.y)
  }

  down(id: number, x: number, y: number, at: number) {
    this.touch ??= { id, x, y, startX: x, startY: y, at, moved: 0 }
  }

  /** `at` is the time of the touch, in milliseconds. */
  move(id: number, x: number, y: number, at: number) {
    const { touch } = this
    if (touch?.id !== id) return
    const dt = (at - touch.at) / 1000
    touch.moved = Math.max(touch.moved, Math.hypot(x - touch.startX, y - touch.startY))
    this.dust.sweep(x, y, x - touch.x, y - touch.y, WIPE_RADIUS * this.scale, dt)
    touch.x = x
    touch.y = y
    touch.at = at
  }

  up(id: number) {
    const { touch } = this
    if (touch?.id !== id) return
    this.touch = null
    if (touch.moved > TAP_SLOP) return
    // The athlete doesn't have to wait to be bumped
    if (this.step === 'waiting') this.swing()
    else if (this.step === 'met' && this.time >= TAP_AGAIN_AFTER) {
      this.go('pulling')
      // The swing picks up exactly where the pull leaves off
      this.pull = SHORT_PULL / (1 - easeIn(SHORT_SWING_FROM / SWING))
    }
  }

  /** The system took the finger away: not a tap. */
  cancel() {
    this.touch = null
  }

  /** The parts of the picture right now, back to front. */
  placements(): Placement[] {
    const { step, time, scale } = this
    // 1 is as far apart as each fist gets, 0 is touching
    let coach = 0
    let athlete = 0
    let burst = 0
    let squash = 0
    let recoil = 0
    let shake = 0
    if (step === 'waiting') {
      coach = this.coachWaits()
      athlete = this.pull
    } else if (step === 'swinging') {
      coach = this.hover * (1 - easeIn((time - 0.2) / (SWING - 0.2)))
      athlete = this.pull * (1 - easeIn(time / SWING))
    } else if (step === 'pulling') {
      const drawn = easeOut(time / PULL)
      coach = COACH_HOVERS * drawn
      athlete = SHORT_PULL * drawn
      burst = 1 - drawn
    } else {
      burst = easeOut(time / 0.18) * (1 + 0.04 * Math.sin(time * 3) * Math.exp(-time))
      squash = Math.exp(-time * 9) * Math.cos(time * 24)
      recoil = Math.exp(-time * 6) * Math.sin(time * 22) * 13
      shake = Math.exp(-time * 8) * Math.sin(time * 60) * 7
    }
    const x = this.center.x + shake * 0.6
    const y = this.center.y - shake
    const [cos, sin] = [Math.cos(ARM_ANGLE), Math.sin(ARM_ANGLE)]
    /** A fist this far along the arms, and a little to the side of their middle. */
    const fist = (part: BumpPart, along: number, aside: number, turned: boolean): Placement => ({
      part,
      x: x + (along * cos - aside * sin) * scale,
      y: y + (along * sin + aside * cos) * scale,
      angle: ARM_ANGLE + (turned ? Math.PI : 0),
      scaleX: scale * (1 - squash * 0.13),
      scaleY: scale * (1 + squash * 0.08),
    })
    const mine = -ATHLETE_AWAY * athlete - 1.5 - recoil
    const parts: Placement[] = []
    if (burst > 0) {
      parts.push({
        part: 'burst',
        x,
        y,
        angle: 0,
        scaleX: scale * burst,
        scaleY: scale * burst,
      })
    }
    parts.push(fist('coach', COACH_AWAY * coach + 1.5 + recoil / 2, 2, true))
    parts.push(fist('athlete', mine, -2, false))
    if (this.hits > 0) parts.push(fist('knuckles', mine, -2, false))
    return parts
  }
}
