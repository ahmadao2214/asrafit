/**
 * How the Bump plays: the coach's fist waits, the athlete's comes up and hits
 * it, and chalk flies. A tap bumps again, a finger wipes the chalk.
 */
import { ARM_ANGLE, drawAthleteFist, drawBurst, drawCoachFist, drawKnuckleChalk } from './bumpArt'
import { ChalkDust } from './dust'
import {
  EasedRoom,
  Finger,
  finishScale,
  type FinishEvents,
  type FinishPlay,
  type FinishRoom,
  type Layer,
} from './play'
import { easeIn, easeOut } from './shapes'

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

/** Where the fists meet, down the room. */
const MEET_AT = 0.455
/** How far left of the fists the athlete's arm is once it is as low as the words. */
const ARM_CLEARS = 236
const COACH_AWAY = 330
const ATHLETE_AWAY = 420
const COACH_HOVERS = 0.2
/** A finger clears chalk this far around it, in the drawing's units. */
const WIPE_RADIUS = 52

type BumpPart = 'burst' | 'coach' | 'athlete' | 'knuckles'

/**
 * Where the fists meet. The middle, unless the window is so wide or short that
 * the athlete's arm would run behind the words: then left, until it clears them.
 */
export function bumpCenter(room: FinishRoom): { x: number; y: number } {
  return {
    x: Math.min(room.width / 2, room.wordsLeft + ARM_CLEARS * finishScale(room)),
    y: room.height * MEET_AT,
  }
}

/** Every part is drawn once and then only moved. */
const PARTS: Readonly<Record<BumpPart, Layer>> = {
  burst: { name: 'burst', key: 0, draw: (pen, { scheme }) => drawBurst(pen, scheme) },
  coach: { name: 'coach', key: 0, draw: (pen, { scheme }) => drawCoachFist(pen, scheme) },
  athlete: {
    name: 'athlete',
    key: 0,
    draw: (pen, { scheme, tone }) => drawAthleteFist(pen, scheme, tone),
  },
  knuckles: { name: 'knuckles', draw: () => {} },
}

export class BumpPlay implements FinishPlay {
  readonly dust: ChalkDust
  private step: BumpStep = 'waiting'
  /** Seconds into the step. */
  private time = 0
  /** How far back this swing starts. */
  private pull = 1
  /** Where the coach's fist was when it did. */
  private hover = COACH_HOVERS
  private hits = 0
  private readonly finger = new Finger()
  private readonly room: EasedRoom

  constructor(
    room: FinishRoom,
    grains: number,
    private readonly events: FinishEvents = {}
  ) {
    this.room = new EasedRoom(room)
    this.dust = new ChalkDust(grains)
  }

  get current(): BumpStep {
    return this.step
  }

  get waiting() {
    return this.step === 'waiting'
  }

  /** Chalk on the athlete's knuckles builds up over the first two bumps. */
  get knuckleChalk(): number {
    return this.hits === 0 ? 0 : this.hits === 1 ? 0.6 : 1
  }

  get scale() {
    return finishScale(this.room.now)
  }

  private get center() {
    return bumpCenter(this.room.now)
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

  advance(dt: number): boolean {
    this.time += dt
    if (this.step === 'waiting' && this.time >= WAIT) this.swing()
    else if (this.step === 'swinging' && this.time >= SWING) {
      this.go('met')
      this.land()
      this.events.onHit?.()
      this.events.onReady?.()
    } else if (this.step === 'pulling' && this.time >= PULL) {
      this.swing(SHORT_SWING_FROM)
    }
    if (this.room.moving) this.reroom(() => this.room.step(dt))
    const dusty = this.dust.step(dt)
    return dusty || this.step !== 'met' || this.time < RESTS_AFTER || this.room.moving
  }

  /** A fist on its way still lands. */
  putOff() {
    return this.waiting
  }

  finish() {
    this.reroom(() => this.room.settle())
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

  resize(room: FinishRoom) {
    this.reroom(() => this.room.resize(room))
  }

  /** The chalk stays with the fists when they move. */
  private reroom(change: () => void) {
    const before = this.center
    change()
    this.dust.shift(this.center.x - before.x, this.center.y - before.y)
  }

  down(id: number, x: number, y: number, at: number) {
    this.finger.down(id, x, y, at)
  }

  move(id: number, x: number, y: number, at: number) {
    const moved = this.finger.move(id, x, y, at)
    if (moved) this.dust.sweep(x, y, moved.dx, moved.dy, WIPE_RADIUS * this.scale, moved.dt)
  }

  up(id: number) {
    if (this.finger.up(id) !== 'tap') return
    // The athlete doesn't have to wait to be bumped
    if (this.step === 'waiting') this.swing()
    else if (this.step === 'met' && this.time >= TAP_AGAIN_AFTER) {
      this.go('pulling')
      // The swing picks up exactly where the pull leaves off
      this.pull = SHORT_PULL / (1 - easeIn(SHORT_SWING_FROM / SWING))
    }
  }

  cancel() {
    this.finger.cancel()
  }

  layers(): Layer[] {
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
    const fist = (part: BumpPart, along: number, aside: number, turned: boolean): Layer => ({
      ...PARTS[part],
      x: x + (along * cos - aside * sin) * scale,
      y: y + (along * sin + aside * cos) * scale,
      angle: ARM_ANGLE + (turned ? Math.PI : 0),
      scaleX: scale * (1 - squash * 0.13),
      scaleY: scale * (1 + squash * 0.08),
    })
    const mine = -ATHLETE_AWAY * athlete - 1.5 - recoil
    const parts: Layer[] = []
    if (burst > 0) {
      parts.push({
        ...PARTS.burst,
        x,
        y,
        angle: 0,
        scaleX: scale * burst,
        scaleY: scale * burst,
      })
    }
    parts.push(fist('coach', COACH_AWAY * coach + 1.5 + recoil / 2, 2, true))
    parts.push(fist('athlete', mine, -2, false))
    if (this.hits > 0) {
      const { knuckleChalk } = this
      parts.push({
        ...fist('knuckles', mine, -2, false),
        key: knuckleChalk,
        draw: (pen, { scheme }) => drawKnuckleChalk(pen, scheme, knuckleChalk),
      })
    }
    return parts
  }
}
