/**
 * What the playable moves share: how hard they are held, how hot the fire is, and a fire that
 * hangs where the athlete has been.
 */
import type { Point } from '../boardInk'
import type { Body } from './body'
import type { Part } from './mesh'
import { clamp, len, lerp, mix, sat, sub, type Vec3 } from './space'
import type { Stage } from './stage'

/** Where the picture is seen from. */
export interface Camera {
  /** Degrees round the athlete and down. */
  yaw: number
  pitch: number
  /** What it looks at, and how far to the side of the middle that is. */
  at: Vec3
  side: number
  /** Metres across the room. */
  width: number
}

/** A fire along a path, tail to head. */
export interface Fire {
  path: Vec3[]
  size: number
  width: number
  reach: number
  /** Past 3 it starts to go white. */
  heat: number
}

/** How a fire trails: each pair is for a fire of size 0 and of size 1. */
interface Trail {
  /** Metres long, and points wide and high on a phone. */
  length: readonly [number, number]
  width: readonly [number, number]
  reach: readonly [number, number]
  rise?: number
  /** How far a held finger stands it up. */
  stand: number
}

/** How a finger left the glass. */
export interface LetGo {
  tap: boolean
  /** Points a second. */
  vx: number
  vy: number
}

const TRAIL_POINTS = 30
/** Seconds of the past the fire's tail shows. */
const TRAIL_AGE = 0.5
/** A press shorter than this is a tap. */
export const TAP_SECONDS = 0.23

export abstract class Act {
  /** Set by the stage that shows it. */
  stage!: Stage
  /** The pose now. */
  last!: Body
  /** How big the fire is, 0 at one week and 1 at ten. */
  size: number
  time = 0
  /** Seconds the finger has been down, or -1. A move that plays itself presses too. */
  press = -1
  /** A finger is on it. */
  touched = false
  /** How far the finger has gone, in metres. Null while it holds still. */
  finger: Vec3 | null = null
  /** How much a long press has built up, 0 to 1. */
  charge = 0
  heat = 0
  /** How far the fire stands up. */
  tall = 0
  protected shake = 0
  protected script: { left: number; run: () => void }[] = []
  protected trace: Vec3[] = []
  private sinceTrace = 0

  constructor(public weeks: number) {
    this.size = this.sizeOf(weeks)
  }

  /** Nothing is burning and nobody is trying. */
  get out() {
    return this.weeks === 0
  }

  protected sizeOf(weeks: number) {
    return weeks ? clamp(Math.log(weeks) / Math.log(10), 0, 1) : 0
  }

  abstract parts(): Part[]
  /** Works out the pose for now, and where the props are with it. */
  protected abstract body(): Body
  protected abstract move(dt: number): void
  /** Where the fire comes from. */
  protected abstract source(): Vec3
  /** Puts every prop where it is, through `stage.place`. */
  abstract place(): void
  abstract camera(): Camera
  /** Straight to this many weeks, at rest. */
  abstract reset(weeks: number): void
  /** The move itself, from start to end. */
  abstract play(): void
  protected abstract moving(): boolean
  protected abstract letGo(from: { charge: number; press: number }, how: LetGo): void
  abstract fires(): Fire[]
  /** Where a fire was, once it is out. */
  ash(): Vec3[] | null {
    return null
  }
  /** Where a play ends and which way a spark flies from there, in metres. */
  strikes(): { at: Vec3; way: Vec3 }[] {
    return []
  }
  /** How hard the muscles work, 0 to 1, and which. */
  abstract glow(): { amount: number; muscles: readonly string[] }
  /** A second athlete's pose. */
  partner?(): Body
  /** The floor runs the way they face, not across the glass. */
  readonly floorTurns: boolean = false

  protected hot(by: number) {
    this.heat = Math.min(9, this.heat + by)
  }

  protected after(seconds: number, run: () => void) {
    this.script.push({ left: seconds, run })
  }

  step(dt: number) {
    this.time += dt
    if (this.script.length) {
      for (const cue of this.script) cue.left -= dt
      const due = this.script.filter(({ left }) => left <= 0)
      this.script = this.script.filter(({ left }) => left > 0)
      for (const { run } of due) run()
    }
    if (this.press >= 0) {
      this.press += dt
      this.charge = this.press < TAP_SECONDS ? 0 : clamp((this.press - 0.1) / 3, 0, 1)
      if (this.charge > 0.02) this.hot(dt * 1.1)
    } else this.heat = Math.max(0, this.heat - dt * (this.heat > 7 ? 0.75 : 0.5))
    this.tall = Math.max(this.charge, this.tall * Math.exp(-dt * 6))
    const shaking = this.press >= 0 ? this.charge ** 2 : 0
    this.shake += (shaking - this.shake) * (1 - Math.exp(-dt * 12))
    this.size += (this.sizeOf(this.weeks) - this.size) * (1 - Math.exp(-dt * 5))
    this.move(dt)
    this.last = this.body()
    this.remember(dt)
  }

  /** Keeps where the fire came from, for its trail. */
  private remember(dt: number) {
    if (this.out) this.trace.length = 0
    this.sinceTrace += dt
    if (this.sinceTrace > 1 / 60) {
      this.sinceTrace %= 1 / 60
      this.trace.unshift(this.source())
      if (this.trace.length > 90) this.trace.length = 90
    }
  }

  /**
   * As if they had stood like this for that many steps, for the fire's trail. Nothing moves, so
   * the pose is worked out once.
   */
  protected stand(steps: number, dt: number) {
    this.step(dt)
    for (let i = 1; i < steps; i++) {
      this.time += dt
      this.remember(dt)
    }
  }

  down() {
    this.press = 0
    this.charge = 0
    this.touched = true
  }

  /** `by` is how far the finger is from where it went down, in points. */
  drag([dx, dy]: Point) {
    this.finger = Math.hypot(dx, dy) < 9 ? null : this.stage.toWorld(dx, dy)
  }

  up(how: LetGo) {
    const from = { charge: this.charge, press: this.press }
    this.press = -1
    this.charge = 0
    this.finger = null
    this.touched = false
    this.letGo(from, how)
  }

  /** Something still moves, the fire aside. */
  get busy() {
    return this.press >= 0 || this.script.length > 0 || this.moving()
  }

  /** Fire along where `source` has been, blown back. A held finger stands it up. */
  protected trail({ length, width, reach, rise = 0.05, stand }: Trail): Fire {
    const { tall, size, stage } = this
    const { blaze } = stage
    const from = this.source()
    const long = lerp(length[0], length[1], size) * (1 + 0.25 * blaze + 0.75 * tall)
    const path: Vec3[] = []
    let last = from
    let run = 0
    for (let i = 0; i < TRAIL_POINTS; i++) {
      const u = i / (TRAIL_POINTS - 1)
      const t = u * TRAIL_AGE * 60
      const q = Math.min(this.trace.length - 1, Math.floor(t))
      const was =
        q < 0 ? from : mix(this.trace[q], this.trace[Math.min(this.trace.length - 1, q + 1)], t - q)
      const back = u * long
      const wave = 0.045 * sat(back / 0.22) * Math.sin(9 * back + stage.clock * 7.5)
      const p: Vec3 = [
        was[0],
        was[1] + back * (1 - 0.35 * tall * u),
        was[2] + wave + rise * back + stand * tall * u ** 1.4,
      ]
      run += i ? len(sub(p, last)) : 0
      last = p
      if (run > long * 1.75) break
      path.unshift(p)
    }
    const flare = 1 + 0.4 * Math.min(1.5, blaze) + 1.15 * tall
    const scale = (stage.room.width / 390) * (1.98 / this.camera().width)
    return {
      path,
      size: Math.max(size, 0.2, tall),
      width: lerp(width[0], width[1], size) * flare * scale,
      reach:
        lerp(reach[0], reach[1], size) * (1 + 0.45 * Math.min(1.5, blaze) + 1.25 * tall) * scale,
      heat: this.heat,
    }
  }
}
