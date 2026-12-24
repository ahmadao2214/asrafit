/**
 * How the Drop plays: a loaded bar falls, breaks the floor and settles in a
 * cloud of chalk that lies where it lands. A tap drops it again, a finger on
 * the bar pulls it up and lets go, and one anywhere else swishes the chalk.
 */
import { ChalkDust, type Throw } from './dust'
import {
  CHIPS_LAST,
  FLOOR_ENDS,
  MOST_CRACKS,
  UNIT,
  breaksBy,
  drawBrokenFloor,
  drawChips,
  drawFarEnd,
  drawNearEnd,
  drawNearSlabs,
  drawShadow,
  type BarPose,
} from './dropArt'
import {
  EasedRoom,
  Finger,
  TAP_SLOP,
  finishScale,
  type FinishEvents,
  type FinishPlay,
  type FinishRoom,
  type Layer,
} from './play'
import { clamp, easeOut } from './shapes'

/**
 * - `waiting`: only the floor.
 * - `falling`: the bar is on its way down.
 * - `down`: it hit, bounces, and rests.
 * - `lifting`: a tap picked it up, to drop it again.
 * - `held`: a finger has it.
 */
export type DropStep = 'waiting' | 'falling' | 'down' | 'lifting' | 'held'

/** Seconds. The first drop hits well inside two of them, with time to see the screen open. */
const WAIT = 0.45
const LIFT = 0.24
/** Steps in space a second gains each second. Heights are in plates' radiuses. */
const GRAVITY = 80
/** How high a tap lifts it. A drop from here is a whole one. */
const LIFT_HEIGHT = 2.2
const HIGHEST = 3.6
/** Too soon after a hit for a touch to pick it up. */
const PICK_UP_AFTER = 0.45
/** The bounces after a whole drop: seconds each takes and how high it goes. */
const BOUNCES = [
  [0.34, 0.42],
  [0.24, 0.13],
  [0.15, 0.035],
] as const
const RESTS_AFTER = 1.25
/** The moment Reduce Motion shows: the bar at rest and most of the chalk down. */
const STILL_AFTER = 3
/** A drop weaker than this isn't felt and breaks no more floor. */
const FELT = 0.45

/** Where the floor is, down the room. */
const FLOOR_AT = 0.73
/** A finger swishes chalk this far around it, in the drawing's units. */
const SWISH_RADIUS = 74
/** The bar can be picked up from this far above the floor line to this far under it. */
const REACH = { above: 255, under: 105 }

const CHALK_FROM: readonly Throw[] = [
  { share: 0.7, puffs: 17, speed: 640, spread: 0.85, bothWays: false, core: 1 },
  { share: 0.3, puffs: 9, speed: 380, spread: 0.85, bothWays: false, core: 0.55 },
]
const CHALK_DEPTH = [46, 24]

export class DropPlay implements FinishPlay {
  readonly dust: ChalkDust
  private step: DropStep = 'waiting'
  /** Seconds into the step. */
  private time = 0
  /** Where this fall started. */
  private from = 0
  private height = 0
  /** Where the finger wants it. */
  private wanted = 0
  /** 1 for a whole drop, less for one from lower. */
  private power = 1
  private cracks = 0
  /** Whether the last hit broke more floor. */
  private breaking = false
  /** The bar turns a little when it is pushed, and springs back. */
  private sway = 0
  private swaySpeed = 0
  private roll = 0.5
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

  get current(): DropStep {
    return this.step
  }

  get waiting() {
    return this.step === 'waiting'
  }

  get scale() {
    return finishScale(this.room.now)
  }

  /** How far the bar is off the floor, in plates' radiuses. */
  get barHeight() {
    return this.height
  }

  /** The middle of the floor on screen. */
  private get floor() {
    const { width, height } = this.room.now
    return { x: width / 2, y: height * FLOOR_AT }
  }

  private go(step: DropStep, time = 0) {
    this.step = step
    this.time = time
  }

  private fall(from: number, power: number) {
    this.from = this.height = from
    this.power = power
    this.go('falling')
  }

  /** The first fall starts just off the top of the screen, however tall that is. */
  private get aboveScreen() {
    return Math.max(5, this.floor.y / this.scale / (UNIT * 0.77) + 0.3)
  }

  private land() {
    this.height = 0
    this.breaking = this.power > FELT && this.cracks < MOST_CRACKS
    if (this.breaking) this.cracks++
    const { x, y } = this.floor
    const { scale, power } = this
    FLOOR_ENDS.forEach((end, i) => {
      const from = y + (end.y + 6) * scale
      this.dust.burst(x + end.x * scale, from, -Math.PI / 2, scale, {
        ...CHALK_FROM[i],
        share: CHALK_FROM[i].share * Math.min(1, 0.25 + power),
        speed: CHALK_FROM[i].speed * (0.35 + 0.65 * power),
        floor: { y: from + 10 * end.scale * scale, depth: CHALK_DEPTH[i] * scale },
      })
    })
  }

  private bounce(): { height: number; tilt: number } {
    let at = this.time
    for (const [seconds, high] of BOUNCES) {
      if (at < seconds) {
        const share = at / seconds
        const peak = high * this.power
        return {
          height: peak * 4 * share * (1 - share),
          tilt: peak * 0.28 * Math.sin(share * Math.PI),
        }
      }
      at -= seconds
    }
    return { height: 0, tilt: 0 }
  }

  advance(dt: number): boolean {
    this.time += dt
    if (this.step === 'waiting') {
      if (this.time >= WAIT) this.fall(this.aboveScreen, 1)
    } else if (this.step === 'falling') {
      this.height = this.from - (GRAVITY * this.time ** 2) / 2
      if (this.height <= 0) {
        this.land()
        this.go('down')
        if (this.power > FELT) this.events.onHit?.()
        this.events.onReady?.()
      }
    } else if (this.step === 'lifting') {
      this.height = LIFT_HEIGHT * easeOut(this.time / LIFT)
      if (this.time >= LIFT) this.fall(LIFT_HEIGHT, 1)
    } else if (this.step === 'held') {
      this.height += (this.wanted - this.height) * Math.min(1, dt * 22)
    }
    if (this.step !== 'down' || this.time < RESTS_AFTER) this.roll += dt * 0.2
    this.swaySpeed += (-this.sway * 70 - this.swaySpeed * 5) * dt
    this.sway = clamp(this.sway + this.swaySpeed * dt, -1, 1)
    if (Math.abs(this.sway) + Math.abs(this.swaySpeed) < 0.01) this.sway = this.swaySpeed = 0
    if (this.room.moving) this.reroom(() => this.room.step(dt))
    const dusty = this.dust.step(dt)
    return (
      dusty ||
      this.step !== 'down' ||
      this.time < RESTS_AFTER ||
      this.sway !== 0 ||
      this.room.moving
    )
  }

  putOff() {
    if (this.step === 'falling' && this.cracks === 0) this.go('waiting')
    return this.waiting
  }

  finish() {
    this.reroom(() => this.room.settle())
    if (this.step === 'down' && this.time >= STILL_AFTER) return
    if (this.step !== 'down') {
      this.power = 1
      this.land()
      this.go('down')
    }
    this.sway = this.swaySpeed = 0
    while (this.time < STILL_AFTER) {
      this.time += 1 / 30
      this.dust.step(1 / 30)
    }
  }

  resize(room: FinishRoom) {
    this.reroom(() => this.room.resize(room))
  }

  /** The chalk stays with the floor when it moves. */
  private reroom(change: () => void) {
    const before = this.floor
    change()
    this.dust.shift(this.floor.x - before.x, this.floor.y - before.y)
  }

  down(id: number, x: number, y: number, at: number) {
    this.finger.down(id, x, y, at)
  }

  move(id: number, x: number, y: number, at: number) {
    const { finger, scale } = this
    const moved = finger.move(id, x, y, at)
    if (!moved) return
    if (this.canPickUp()) this.go('held')
    if (this.step === 'held') {
      this.wanted = clamp((finger.startY - y) / (UNIT * scale), 0, HIGHEST / 1.15) * 1.15
    }
    this.swaySpeed += (moved.dx / scale) * (this.step === 'held' ? 0.05 : 0.018)
    this.dust.sweep(x, y, moved.dx, moved.dy, SWISH_RADIUS * scale, moved.dt)
  }

  /** A finger that started on the resting bar and went up more than sideways takes it along. */
  private canPickUp() {
    const { x, y, startX, startY, moved } = this.finger
    if (this.step !== 'down' || this.time < PICK_UP_AFTER || moved <= TAP_SLOP) return false
    const above = (this.floor.y - startY) / this.scale
    return above < REACH.above && above > -REACH.under && startY - y > Math.abs(x - startX) * 0.9
  }

  up(id: number) {
    const did = this.finger.up(id)
    if (this.step === 'held') {
      if (did) this.letGo()
    } else if (did === 'tap') {
      // The athlete doesn't have to wait for it
      if (this.step === 'waiting') this.fall(this.aboveScreen, 1)
      else if (this.step === 'down' && this.time >= PICK_UP_AFTER) this.go('lifting')
    }
  }

  private letGo() {
    this.fall(this.height, clamp(this.height / LIFT_HEIGHT, 0.12, 1.15))
  }

  cancel() {
    this.finger.cancel()
    if (this.step === 'held') this.letGo()
  }

  layers(): Layer[] {
    const { step, time, power, cracks, scale, sway } = this
    const down = step === 'down'
    const bounce = down ? this.bounce() : { height: this.height, tilt: 0 }
    const shake = down ? Math.exp(-time * 7) * Math.sin(time * 70) * 9 * power : 0
    const place = { x: this.floor.x, y: this.floor.y + shake * scale, scaleX: scale, scaleY: scale }
    const pose: BarPose = { ...bounce, sway, roll: this.roll }
    const resting = down && time >= RESTS_AFTER && sway === 0
    const broken = down && this.breaking ? breaksBy(time) : 1
    const parts: Layer[] = []
    if (cracks > 0) {
      parts.push({
        name: 'floor',
        key: broken === 1 ? cracks : undefined,
        draw: (pen, { scheme }) => drawBrokenFloor(pen, scheme, cracks, broken),
      })
    } else if (step === 'falling') {
      const close = clamp(1 - this.height / 4.6, 0, 1)
      parts.push({
        name: 'shadow',
        draw: (pen, { scheme }) => drawShadow(pen, scheme, close),
      })
    }
    if (step === 'waiting') return []
    const key = resting ? pose.roll : undefined
    parts.push({ name: 'far', key, draw: (pen, { scheme }) => drawFarEnd(pen, scheme, pose) })
    if (cracks > 0) {
      const slabs = cracks === 1 ? broken : 1
      parts.push({
        name: 'slabs',
        key: slabs === 1 ? 0 : undefined,
        draw: (pen, { scheme }) => drawNearSlabs(pen, scheme, slabs),
      })
    }
    parts.push({ name: 'near', key, draw: (pen, { scheme }) => drawNearEnd(pen, scheme, pose) })
    if (down && time < CHIPS_LAST) {
      parts.push({
        name: 'chips',
        draw: (pen, { scheme }) => drawChips(pen, scheme, time, power),
      })
    }
    return parts.map((part) => ({ ...part, ...place }))
  }
}
