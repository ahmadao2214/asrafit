/**
 * The ball, once it is still: bat it, carry it, throw it round the whole screen. The fire is
 * energy: it takes in speed for as long as the speed lasts, and leaks it slowly.
 */
import { clamp, easeInOut, lerp, rgba, smooth, type Pen, type Point } from '../../boardInk'
import { seeded } from '../../finish/shapes'
import type { SportSlug } from '../../sportTokens'
import { ballStrike, drawBall, flightOf, placeOf, restTurn } from '../ball'
import { drawAsh, drawFlint, drawFloor, type PictureBox } from '../fire'
import { drawFlame, drawSmoke, drawSparks, drawTrail, strokeInk, type StreakColors } from '../ink'
import type { StreakLook } from '../look'
import { REST, SETTLE } from '../play'
import { HEAT, drawBursts, drawRays, hotColors, leap, older, type Burst } from './effects'
import { flingOf, turnTo, type Sample } from './fling'
import { STREAK_SOUNDS, type HitHeard } from './sounds'
import { NO_BODY, NO_NUDGE, STEP, Shake, TAP_POINTS, TAP_SECONDS } from './toy'
import type { Nudge, Reach, Room, Toy } from './toy'

/** How the real one behaves. */
interface Feel {
  /** How much of its speed a bounce gives back. */
  bounce: number
  /** How much the air slows it. */
  air: number
  /** Its height lying down, against a round one. */
  flat: number
  /** How far it squashes. */
  give: number
  /** It points the way it flies, turned this much. */
  aim?: number
  /** It bounces anywhere. */
  odd?: boolean
  /** It sails. */
  glide?: boolean
  /** It slides. */
  slide?: boolean
}
const USUAL: Feel = { bounce: 0.7, air: 0.12, flat: 1, give: 0.1 }
const FEEL: Partial<Record<SportSlug, Partial<Feel>>> = {
  basketball: { bounce: 0.8 },
  soccer: { bounce: 0.72 },
  volleyball: { bounce: 0.74, air: 0.5 },
  football: { bounce: 0.62, odd: true, flat: 0.66, aim: 0.1 },
  rugby: { bounce: 0.64, odd: true, flat: 0.7, aim: 0.1 },
  baseball: { bounce: 0.5, give: 0.05 },
  softball: { bounce: 0.46, give: 0.05 },
  cricket: { bounce: 0.48, give: 0.04 },
  'field-hockey': { bounce: 0.52, give: 0.03 },
  lacrosse: { bounce: 0.76 },
  tennis: { bounce: 0.78 },
  pickleball: { bounce: 0.66, air: 0.8, give: 0.05 },
  golf: { bounce: 0.84, give: 0.03 },
  badminton: { bounce: 0.16, air: 4.2, aim: -2.1, give: 0.05 },
  'ultimate-frisbee': { bounce: 0.3, flat: 0.45, glide: true, give: 0.05 },
  'ice-hockey': { bounce: 0.24, flat: 0.45, slide: true, give: 0.02 },
}

const GRAVITY = 1750
/** Only for how hard a hit sounds. */
const POINTS_PER_METRE = 225
/** It goes back by itself after lying still this long, or this long after the last touch. */
const LIES = 0.55
const LONGEST = 7
/** Seconds of the flight back, and of its trail finding its shape again. */
const HOME = 0.72
const LAND = 0.42

/** Energy to size: more for more, slowing near the top so it never runs out. */
const sizeOf = (energy: number) => energy / (1 + energy * 0.16)

/** The last `length` points of a path. */
function tailOf(path: readonly Point[], length: number): Point[] {
  const tail: Point[] = [path[path.length - 1]]
  let far = 0
  for (let i = path.length - 2; i >= 0; i--) {
    const [x, y] = tail[tail.length - 1]
    const step = Math.hypot(x - path[i][0], y - path[i][1])
    if (far + step >= length) {
      const share = (length - far) / (step || 1)
      tail.push([lerp(x, path[i][0], share), lerp(y, path[i][1], share)])
      break
    }
    far += step
    tail.push(path[i])
  }
  return tail.reverse()
}

/** The same path as `count` points, evenly spaced. */
function evenly(path: readonly Point[], count: number): Point[] {
  const at = [0]
  for (let i = 1; i < path.length; i++) {
    at.push(at[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]))
  }
  const length = at[at.length - 1] || 1
  let i = 1
  return Array.from({ length: count }, (_, k): Point => {
    const far = (k / (count - 1)) * length
    while (i < path.length - 1 && at[i] < far) i++
    const share = clamp((far - at[i - 1]) / (at[i] - at[i - 1] || 1))
    return [lerp(path[i - 1][0], path[i][0], share), lerp(path[i - 1][1], path[i][1], share)]
  })
}

interface Held {
  /** From the finger to the middle of the ball. */
  grab: Point
  want: Point
  path: Sample[]
  since: number
  /** The furthest the finger has been from where it came down. */
  moved: number
  /** Where it came down. */
  from: Point
}

interface Dust {
  x: number
  y: number
  vx: number
  vy: number
  age: number
  life: number
  size: number
}

/** `still` is in its place, `landed` too: only its fire still dies down. */
type Step = 'still' | 'held' | 'free' | 'home' | 'landed'

export class BallToy implements Toy {
  readonly moment = null
  readonly body = NO_BODY
  readonly flipped = false
  readonly behind = false
  private readonly feel: Feel
  private readonly radius: number
  /** The chalk line it stands on. */
  private readonly line: number
  private readonly home: Point
  private readonly homeTurn: number
  private readonly flight: readonly Point[]
  private room: Room

  private step: Step = 'still'
  private grip: Held | null = null
  private x: number
  private y: number
  private vx = 0
  private vy = 0
  private turn: number
  private spin = 0
  private grounded = false
  private squash = 0
  private squashAngle = 0
  private trail: { x: number; y: number; at: number }[] = []

  private time = 0
  private touched = 0
  private lain = 0
  private heat = 0
  private energy = 0
  /** Its speed, evened out. */
  private pace = 0
  /** The flame round a ball that is held still. */
  private flame = 0
  private holding = 0
  private blazing = false
  /** Chalk rays round it, from 1 down. */
  private rays = 0
  private bursts: Burst[] = []
  private dust: Dust[] = []
  private rings: { x: number; size: number; age: number }[] = []
  private readonly quake = new Shake()
  private bump = { x: 0, y: 0, turn: 0, age: 1 }
  /** The way back: when it began, from where, and the trail it came down with. */
  private wayBack = { at: 0, from: [0, 0] as Point, turn: 0, trail: [] as Point[] }

  constructor(
    private readonly sport: SportSlug,
    private readonly look: StreakLook,
    private readonly box: PictureBox,
    private readonly colors: StreakColors,
    /** Something hit something. */
    private readonly felt: (strong: boolean) => void,
    private readonly heard: HitHeard
  ) {
    this.feel = { ...USUAL, ...FEEL[sport] }
    const { floor, radius, rest, dropped } = placeOf(box, look)
    this.radius = radius
    this.line = floor
    const out = look.fire === 'out'
    this.home = out ? dropped : rest
    this.homeTurn = out ? 0.5 : restTurn(sport)
    this.flight = flightOf(box, look)
    this.room = { top: 0, bottom: box.height, number: null }
    ;[this.x, this.y] = this.home
    this.turn = this.homeTurn
  }

  get on(): boolean {
    return this.step !== 'still'
  }

  get held(): boolean {
    return this.grip !== null
  }

  get reach(): Reach {
    const half = Math.max(50, this.radius * 1.5)
    return { x: this.x, y: this.y, halfWidth: half, halfHeight: half }
  }

  get shake(): Point {
    return this.quake.at
  }

  get nudge(): Nudge {
    const { x, y, turn, age } = this.bump
    if (age >= 0.42) return NO_NUDGE
    const share = 1.7 * Math.sin(age * 15) * Math.exp(-age * 9)
    return { x: x * share, y: y * share, turn: turn * share }
  }

  private get burns(): boolean {
    return this.look.fire === 'burning' || this.look.fire === 'low'
  }

  enter(room: Room): void {
    this.room = room
  }

  down(x: number, y: number, at: number): void {
    if (this.step === 'still' || this.step === 'landed') {
      this.bursts = []
      this.trail = this.flight.slice(4).map(([px, py], i, all) => ({
        x: px,
        y: py,
        at: this.time - 0.62 * (1 - i / (all.length - 1)),
      }))
      if (!this.burns) this.trail = []
    }
    this.step = 'held'
    this.grip = {
      grab: [this.x - x, this.y - y],
      want: [this.x, this.y],
      path: [[at, x, y]],
      since: at,
      moved: 0,
      from: [x, y],
    }
    this.vx = this.vy = 0
    this.holding = 0
    this.squash = 0.1
    this.squashAngle = Math.PI / 2
  }

  move(x: number, y: number, at: number): void {
    const { grip: held } = this
    if (!held) return
    held.want = [x + held.grab[0], y + held.grab[1]]
    held.moved = Math.max(held.moved, Math.hypot(x - held.from[0], y - held.from[1]))
    if (at > held.path[held.path.length - 1][0]) held.path = [...held.path.slice(-47), [at, x, y]]
  }

  up(at: number): void {
    const { grip: held } = this
    if (!held) return
    this.letGo()
    this.warm(1)
    this.felt(false)
    if (held.moved < TAP_POINTS && at - held.since < TAP_SECONDS) {
      this.heard(...this.sound(2.4))
      return this.bat(held.from[0])
    }
    const [vx, vy] = flingOf(held.path, at)
    const speed = Math.hypot(vx, vy)
    const share = Math.min(1, (this.box.width * 16) / (speed || 1))
    this.vx = vx * share
    this.vy = vy * share
    this.spin = this.vx / 42
    this.heard('air', speed / POINTS_PER_METRE)
  }

  /** Its own sound, at so many metres a second. */
  private sound(speed: number): Parameters<HitHeard> {
    const [sound, size] = STREAK_SOUNDS[this.sport]
    return [sound, speed, size]
  }

  cancel(): void {
    if (!this.grip) return
    this.letGo()
    this.vx = this.vy = this.spin = 0
  }

  private letGo(): void {
    this.grip = null
    this.step = 'free'
    this.touched = this.time
    this.lain = 0
  }

  /** Up it goes, away from the side it was hit on. */
  private bat(from: number): void {
    const { feel } = this
    const off = (this.x - from) / this.radius
    const random = seeded(Math.round(this.time * 997) + 3)()
    const lift = Math.sqrt(2 * GRAVITY * Math.max(90, this.box.height * 0.46))
    this.vx = clamp(off * 190 + (random - 0.5) * 120, -330, 330)
    this.vy = -Math.min(960, lift * (feel.air > 2 ? 1.75 : feel.glide ? 0.8 : 1))
    this.spin = this.vx / 26 + (this.vx < 0 ? -3 : 3)
    this.squash = 0.22
    this.squashAngle = Math.PI / 2
  }

  private warm(by: number): void {
    const before = this.heat
    this.heat = Math.min(HEAT + 2.5, this.heat + by)
    if (before < HEAT && this.heat >= HEAT) {
      this.rays = 1
      this.felt(true)
    }
  }

  advance(seconds: number): void {
    const steps = Math.max(1, Math.ceil(seconds / STEP))
    for (let i = 0; i < steps && this.on; i++) this.tick(seconds / steps)
  }

  private tick(dt: number): void {
    if (dt <= 0) return
    this.time += dt
    this.quake.advance(dt)
    this.bump.age += dt
    this.rays = Math.max(0, this.rays - dt * 2.7)
    this.squash *= Math.exp(-dt * 11)
    this.bursts = older(this.bursts, dt)
    this.dust = this.dust.filter((grain) => (grain.age += dt) < grain.life)
    for (const grain of this.dust) {
      grain.x += grain.vx * dt
      grain.y += grain.vy * dt
      grain.vy += 260 * dt
    }
    this.rings = this.rings.filter((ring) => (ring.age += dt) < 0.7)

    if (this.step === 'held') this.carry(dt)
    else {
      this.heat = Math.max(0, this.heat - dt * (this.heat >= HEAT ? 0.75 : 0.55))
      if (this.step === 'free') this.fly(dt)
      else this.goHome()
    }
    this.burn(dt)

    const long = 0.3 + 0.34 * sizeOf(this.energy)
    this.trail.push({ x: this.x, y: this.y, at: this.time })
    this.trail = this.trail.filter(({ at }) => this.time - at < long)
  }

  private burn(dt: number): void {
    const { step } = this
    const speed = Math.hypot(this.vx, this.vy)
    const loose = step === 'held' || step === 'free'
    const flame =
      (step === 'held' ? lerp(0.5, 1, clamp(this.holding / 1.6)) : 0.34) *
      (1 - clamp((speed - 90) / 420)) *
      (loose ? 1 : 0)
    this.flame = lerp(this.flame, flame, 1 - Math.exp(-dt * (flame > this.flame ? 9 : 14)))
    this.pace = lerp(this.pace, speed, 1 - Math.exp(-dt * 12))
    const quick = loose ? this.pace / this.box.width : 0
    const gain = (step === 'held' ? 0.19 : 0.1) * Math.max(0, quick - 0.8)
    this.energy = Math.max(0, this.energy + dt * (gain - (loose ? 0.36 : 1.6) * this.energy))
    if (this.energy > 0.25) {
      this.heat = Math.max(this.heat, Math.min(HEAT + 2, 3 + this.energy * 3.4))
    }
    if (this.energy >= 1.2 && !this.blazing) {
      this.blazing = true
      this.rays ||= 1
      this.felt(true)
    }
    if (this.energy < 0.6) this.blazing = false
  }

  private carry(dt: number): void {
    const { grip: held, feel, radius, room, box } = this
    if (!held) return
    this.holding += dt
    if (this.holding > 0.25 && this.heat < HEAT + 1) this.warm(dt * 2.9)
    const [fromX, fromY] = [this.x, this.y]
    this.x = clamp(held.want[0], radius * 0.6, box.width - radius * 0.6)
    this.y = clamp(held.want[1], room.top + radius * 0.6, room.bottom - radius * feel.flat)
    this.vx = (this.x - fromX) / dt
    this.vy = (this.y - fromY) / dt
    if (feel.aim !== undefined && Math.hypot(this.vx, this.vy) > 240) {
      this.turn += turnTo(this.turn, Math.atan2(this.vy, this.vx) + feel.aim) * Math.min(1, dt * 14)
    } else if (feel.glide || feel.slide) {
      this.turn += turnTo(this.turn, 0) * Math.min(1, dt * 8)
    } else this.turn += ((this.vx * dt) / radius) * 0.35
  }

  private fly(dt: number): void {
    for (let i = 0; i < 4; i++) this.flyOn(dt / 4)
    const slow = this.grounded && Math.hypot(this.vx, this.vy) < 46
    this.lain = slow ? this.lain + dt : 0
    if (this.lain <= LIES && this.time - this.touched <= LONGEST) return
    this.step = 'home'
    this.wayBack = { at: this.time, from: [this.x, this.y], turn: this.turn, trail: [] }
  }

  private flyOn(dt: number): void {
    const { feel, radius, line, room, box } = this
    const tall = radius * feel.flat
    const speed = Math.hypot(this.vx, this.vy)
    const falls = feel.air > 2
    const sails = feel.glide && !this.grounded
    this.vy += GRAVITY * (sails ? lerp(0.62, 0.16, clamp(Math.abs(this.vx) / 700)) : 1) * dt
    const air = feel.air * (falls ? clamp(speed / 500, 0.25, 2.2) : 1)
    this.vx *= Math.exp(-air * dt)
    this.vy *= Math.exp(-air * dt * (falls && this.vy > 0 ? 1.5 : 1))
    if (falls) this.vy = Math.min(330, this.vy)
    const before = this.y
    this.x += this.vx * dt
    this.y += this.vy * dt
    this.grounded = false

    // The chalk line can be hit from both sides
    if (this.y + tall > line && before + tall <= line + 2 && this.vy >= 0) {
      this.landOn(line, tall, dt, true)
    } else if (this.y - tall < line + 2 && before - tall >= line && this.vy < 0) {
      this.y = line + 2 + tall
      this.hit(this.x, line, 0, 1, -this.vy, true)
      this.vy *= -feel.bounce
    }
    if (this.y + tall > room.bottom) this.landOn(room.bottom, tall, dt, false)
    if (this.y - tall < room.top) {
      this.y = room.top + tall
      this.hit(this.x, room.top, 0, 1, -this.vy)
      this.vy = Math.abs(this.vy) * feel.bounce
    }
    for (const [wall, way] of [
      [0, 1],
      [box.width, -1],
    ] as const) {
      if ((this.x - wall) * way >= radius) continue
      this.x = wall + radius * way
      this.hit(wall, this.y, way, 0, -this.vx * way)
      this.vx = Math.abs(this.vx) * feel.bounce * way
      this.spin *= -0.6
    }
    this.offTheNumber(dt)
    this.x = clamp(this.x, radius, box.width - radius)
    this.y = clamp(this.y, room.top + tall, room.bottom - tall)
    this.roll(dt)
  }

  private landOn(y: number, tall: number, dt: number, chalk: boolean): void {
    const { feel, radius } = this
    const speed = this.vy
    this.y = y - tall
    if (speed <= 70) {
      this.vy = 0
      this.grounded = true
      this.vx *= Math.exp(-dt * (feel.slide ? 0.75 : feel.flat < 1 ? 4 : 1.5))
      this.spin = feel.flat < 1 ? this.spin * Math.exp(-dt * 9) : this.vx / radius
      return
    }
    this.vy = -speed * feel.bounce
    this.hit(this.x, y, 0, -1, speed, chalk)
    if (feel.odd && speed > 150) {
      const random = seeded(Math.round(this.time * 7919))
      this.vx += (random() - 0.45) * speed * 0.95
      this.vy *= 0.55 + 0.75 * random()
      this.spin += (random() - 0.5) * 22
    }
    this.spin = lerp(this.spin, this.vx / radius, 0.55)
    if (!feel.slide) this.vx *= 0.93
  }

  private offTheNumber(dt: number): void {
    const { number } = this.room
    const { feel, radius } = this
    if (!number || this.y <= this.line) return
    const x = Math.min(this.x, number.right)
    const y = clamp(this.y, number.top, number.bottom)
    const far = Math.hypot(this.x - x, this.y - y)
    if (far >= radius * 0.96) return
    let [nx, ny] = [1, 0]
    if (far) {
      nx = (this.x - x) / far
      ny = (this.y - y) / far
      this.x = x + nx * radius * 0.96
      this.y = y + ny * radius * 0.96
    } else this.x = number.right + radius
    const into = -(this.vx * nx + this.vy * ny)
    if (into <= 0) return
    this.hit(x, y, nx, ny, into)
    const share = clamp(into / 900)
    if (share >= 0.09) {
      this.bump = { x: -nx * 7 * share, y: -ny * 9 * share, turn: (nx || 0.3) * -3 * share, age: 0 }
    }
    const back = into > 70 ? feel.bounce : 0
    this.vx += (1 + back) * into * nx
    this.vy += (1 + back) * into * ny
    if (ny < -0.9 && !back) {
      this.grounded = true
      this.vx *= Math.exp(-dt * 3)
    }
  }

  private roll(dt: number): void {
    const { feel } = this
    const speed = Math.hypot(this.vx, this.vy)
    /** The nearer of its two flat sides. */
    const flat = Math.abs(turnTo(0, this.turn)) < Math.PI / 2 ? 0 : Math.PI
    const toward = (angle: number, rate: number) => {
      this.turn += turnTo(this.turn, angle) * Math.min(1, dt * rate)
    }
    if (feel.aim !== undefined && !this.grounded && speed > 120) {
      toward(Math.atan2(this.vy, this.vx) + feel.aim, feel.odd ? 5 : 13)
      if (feel.odd) this.turn += this.spin * dt * 0.35
    } else if (feel.odd) toward(flat, 7)
    else if (feel.glide) toward(this.grounded ? 0 : clamp(this.vx / 2600, -0.3, 0.3), 8)
    else if (feel.slide) {
      if (this.grounded) toward(flat, 14)
      else this.turn += this.spin * dt * 0.5
    } else if (feel.aim !== undefined) toward(-2.75, 8)
    else this.turn += this.spin * dt
  }

  /** It hit something at `x`, `y` that faces `nx`, `ny`. */
  private hit(x: number, y: number, nx: number, ny: number, speed: number, chalk = false): void {
    const share = clamp(speed / 900)
    if (share < 0.09) return
    const angle = Math.atan2(ny, nx)
    const force = clamp(speed / this.box.width / 9) * (0.35 + sizeOf(this.energy))
    if (force > 0.16 && this.bursts.length < 4) {
      this.bursts.push({
        x,
        y,
        radius: 26 + 120 * Math.min(1.5, force),
        age: 0,
        life: 0.24 + 0.2 * Math.min(1, force),
        seed: Math.round(this.time * 100),
        angle,
      })
      this.quake.start(Math.min(7, force * 6))
    }
    this.squash = Math.max(this.squash, this.feel.give * (0.5 + share * 1.1))
    this.squashAngle = angle
    this.felt(share > 0.75)
    this.heard(...this.sound(speed / POINTS_PER_METRE))
    const random = seeded(Math.round(this.time * 1000))
    for (let i = 0; i < Math.round(4 + share * 12); i++) {
      const way = angle + (random() - 0.5) * 2.6
      const fast = (30 + 150 * random()) * share
      this.dust.push({
        x,
        y,
        vx: Math.cos(way) * fast,
        vy: Math.sin(way) * fast,
        age: 0,
        life: 0.25 + 0.3 * random(),
        size: 0.8 + 1.3 * random(),
      })
    }
    if (chalk) this.rings.push({ x, size: share * 11, age: 0 })
  }

  private goHome(): void {
    const { box, wayBack, home, feel } = this
    const since = this.time - wayBack.at
    if (this.step === 'landed') {
      if (since >= SETTLE) this.rest()
      return
    }
    const share = clamp(since / HOME)
    const [a, b, c, d] = [
      (1 - share) ** 3,
      3 * (1 - share) ** 2 * share,
      3 * (1 - share) * share * share,
      share ** 3,
    ]
    const [fromX, fromY] = wayBack.from
    const over = [lerp(fromX, box.width * 0.1, 0.55), Math.min(fromY, this.line - this.radius) - 26]
    const near = [home[0] - Math.max(110, box.width * 0.42), home[1] + box.height * 0.13]
    this.x = a * fromX + b * over[0] + c * near[0] + d * home[0]
    this.y = a * fromY + b * over[1] + c * near[1] + d * home[1]
    const round = feel.aim === undefined && feel.flat === 1
    this.turn =
      wayBack.turn +
      turnTo(wayBack.turn, this.homeTurn) * easeInOut(share) +
      (round ? Math.PI * 2 * leap(share) : 0)
    if (share < 1) return
    this.step = 'landed'
    this.turn = this.homeTurn
    this.wayBack.trail = evenly(
      tailOf([...this.trail.map(({ x, y }): Point => [x, y]), home], 150),
      this.flight.length
    )
  }

  /** Exactly as it was before anybody touched it. */
  private rest(): void {
    this.step = 'still'
    ;[this.x, this.y] = this.home
    this.turn = this.homeTurn
    this.vx = this.vy = this.spin = this.pace = 0
    this.heat = this.energy = this.flame = this.rays = this.squash = 0
    this.trail = []
    this.bursts = []
    this.dust = []
    this.rings = []
  }

  /** On the way home the fire's clock slows to where it rests. */
  private get clock(): number {
    if (this.step !== 'home' && this.step !== 'landed') return REST - SETTLE + this.time
    const left = 1 - clamp((this.time - this.wayBack.at) / SETTLE)
    return REST - SETTLE * left * left
  }

  back(pen: Pen): void {
    const { box, colors, rings, line } = this
    if (this.look.fire === 'out') {
      drawAsh(pen, this.flight, 9, ([x, y], k) => [x + k * 3, y + k * 5], colors)
      const { rest } = placeOf(box, this.look)
      drawSmoke(pen, rest, Math.min(80, rest[1] - 8), this.clock, colors)
    }
    if (!rings.length) return drawFloor(pen, box, colors)
    // The chalk line rings where it was hit
    const height = (x: number) =>
      rings.reduce(
        (sum, ring) =>
          sum +
          ring.size *
            Math.exp(-ring.age * 6.5) *
            Math.cos(ring.age * 46) *
            Math.exp(-(((x - ring.x) / 62) ** 2)),
        0
      )
    const across = Array.from({ length: 25 }, (_, i): Point => {
      const x = lerp(24, box.width - 24, i / 24)
      return [x, line + 1.5 + height(x)]
    })
    strokeInk(pen, across, 2.2, 9, colors.words, colors, { alpha: 0.7, taper: 20 })
  }

  over(pen: Pen): void {
    if (!this.on) return
    const { look, x, y, dust, burns } = this
    const t = this.clock
    /** How far its trail is back in its own shape. */
    const landed = this.step === 'landed' ? smooth((this.time - this.wayBack.at - HOME) / LAND) : 0
    const colors = burns ? hotColors(this.colors, this.heat * (1 - landed)) : this.colors
    if (burns) this.drawFire(pen, this.path(landed), landed, t, colors)
    drawBursts(pen, this.bursts, t, colors, burns)
    if (this.rays > 0) drawRays(pen, [x, y], this.rays, colors, 40)
    for (const { x: gx, y: gy, size, age, life } of dust) {
      pen.fillStyle = rgba(colors.words, (1 - age / life) * 0.8)
      pen.beginPath()
      pen.arc(gx, gy, size, 0, Math.PI * 2)
      pen.fill()
    }
    this.drawBall(pen, colors)
    // However often it was hit on the way, its move ends once: back home
    const struck = this.step === 'landed' ? this.time - this.wayBack.at - HOME : undefined
    if (look.fire === 'none')
      drawFlint(pen, [ballStrike(this.box, look)], struck, look, this.box, colors)
  }

  /** Where it has been, the oldest of it rising like smoke, or its own trail once it is home. */
  private path(landed: number): Point[] {
    const { flight, box, energy } = this
    if (this.step === 'landed') {
      return this.wayBack.trail.map(([x, y], i): Point => [
        lerp(x, flight[i][0], landed),
        lerp(y, flight[i][1], landed),
      ])
    }
    let path = this.trail.map(({ x, y, at }): Point => {
      const age = this.time - at
      return [x + Math.sin(at * 17) * age * 9, y - (age * age * 250 + age * 60) / (1 + energy)]
    })
    if (path.length < 2) path = [[this.x, this.y - 9]]
    path.push([this.x, this.y])
    const length =
      lerp(120, 185, this.look.size) * clamp(box.height / 230, 0.7, 1) +
      this.heat * 5 +
      box.width * 0.85 * sizeOf(energy)
    const even = evenly(tailOf(path, length), 25 + Math.round(20 * Math.min(1.6, energy)))
    even[even.length - 1] = [this.x, this.y]
    return even
  }

  private drawFire(
    pen: Pen,
    path: readonly Point[],
    landed: number,
    t: number,
    colors: StreakColors
  ): void {
    const { look, box, heat, radius } = this
    const { size } = look
    const low = look.fire === 'low'
    const more = sizeOf(this.energy) * (1 - landed)
    const hot = clamp(heat / HEAT) * (1 - landed)
    const power = 1 + 0.3 * hot + 0.5 * more
    // A low fire comes up while it is played with, and is low again after
    const up = low ? Math.max(hot, clamp(more)) : 1
    const wide = low ? lerp(13, 26, up) : lerp(24, 62, size)
    const reach = low ? lerp(16, 26, up) : lerp(20, 88, size)
    drawTrail(pen, path, colors, {
      width: wide * power * clamp(box.height / 230, 0.7, 1),
      reach:
        reach * power * clamp(box.height / 250, 0.55, 1) * lerp(0.8, 1, landed) * (1 + 1.15 * more),
      t,
      from: lerp(lerp(0.3, 0, size), low ? 0.62 : lerp(0.74, 0.04, size), landed),
      gaps: 0.45 * (1 - up),
    })
    if (this.flame > 0.03) {
      drawFlame(
        pen,
        [this.x, this.y + radius * 0.55],
        radius * (1.02 + 0.42 * this.flame),
        radius * (1.2 + 5.2 * this.flame ** 2) * lerp(0.75, 1, size),
        t,
        colors,
        { round: radius }
      )
    }
    const head = path[path.length - 1]
    const middle = path[Math.floor(path.length * 0.6)]
    if (low && landed) {
      const high = Math.min(70, middle[1] - 10)
      drawSmoke(pen, [middle[0], middle[1] - 4], high, t, colors, 0.5 * landed)
    }
    drawSparks(
      pen,
      {
        x: (head[0] + middle[0]) / 2,
        y: (head[1] + middle[1]) / 2 + lerp(20, 10, landed),
        width: lerp(70, 60, landed) + 90 * more,
        height: lerp(80, 70, landed) + 140 * more,
      },
      Math.round((low ? 0 : 3 + 13 * size) + (heat >= HEAT ? 14 : heat) * (1 - landed) + 22 * more),
      t,
      colors
    )
  }

  private drawBall(pen: Pen, colors: StreakColors): void {
    const { squash, squashAngle: angle, radius } = this
    pen.save()
    pen.translate(this.x, this.y)
    if (squash > 0.004) {
      if (this.step === 'free') {
        pen.translate(-Math.cos(angle) * radius * squash, -Math.sin(angle) * radius * squash)
      }
      pen.rotate(angle)
      pen.scale(1 - squash, 1 + squash * 0.7)
      pen.rotate(-angle)
    }
    drawBall(pen, this.sport, [0, 0], radius, this.turn, colors)
    pen.restore()
  }
}
