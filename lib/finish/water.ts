/**
 * The drink in the Pour: a surface that waves, the ice on it, and drops thrown
 * off by a finger. Heights go down the screen, from the level it rests at.
 */
import { clamp, mix, seeded } from './shapes'

/** Ice, as it floats: where on screen, its turn, and its size. */
export interface Cube {
  index: number
  x: number
  y: number
  angle: number
  size: number
  /** How much lower or higher than the surface it sits. */
  sits: number
  vx: number
  vy: number
  spin: number
  /** Where it drifts back to and how it lies there. */
  homeX: number
  homeAngle: number
}

interface Drop {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  light: boolean
  landed: boolean
}

const COLUMNS = 54
/** How stiff the surface is between columns, and toward level. */
const TENSION = 3000
const LEVELLING = 9
/** Waves die down faster once nobody has touched them for a while, and end by now. */
const CALMS_AFTER = 2.5
const STILL_AFTER = 9
const GRAVITY = 1500
const MOST_DROPS = 90

export class Water {
  readonly cubes: Cube[] = []
  drops: Drop[] = []
  /** Whether anything still moves enough to see. */
  busy = false
  private readonly high = new Float32Array(COLUMNS)
  private readonly speed = new Float32Array(COLUMNS)
  private readonly gap: number
  private readonly random = seeded(12)
  private untouched = 0

  constructor(
    private readonly width: number,
    private readonly scale: number
  ) {
    this.gap = width / (COLUMNS - 1)
  }

  /** How far under its level the surface is at `x`. */
  at(x: number): number {
    const u = clamp(x / this.gap, 0, COLUMNS - 1.001)
    const i = Math.floor(u)
    return mix(this.high[i], this.high[i + 1], u - i)
  }

  private slope(x: number) {
    return (this.at(x + 14) - this.at(x - 14)) / 28
  }

  /** Something falls in at `x`. */
  kick(x: number, speed: number, reach = 26) {
    this.untouched = 0
    for (let i = 0; i < COLUMNS; i++) {
      const q = (i * this.gap - x) / (reach * this.scale)
      if (Math.abs(q) < 3) this.speed[i] += speed * Math.exp(-q * q)
    }
  }

  /** A finger through the drink piles it up in front and pulls it down behind. */
  push(x: number, y: number, dx: number, dy: number, level: number) {
    const { scale: s, random } = this
    if (y <= level + this.at(x) - 46 * s) return
    this.untouched = 0
    const mx = clamp(dx, -46 * s, 46 * s)
    const my = clamp(dy, -46 * s, 46 * s)
    const depth = clamp(1 - (y - level - 60 * s) / (260 * s), 0.35, 1)
    for (let i = 0; i < COLUMNS; i++) {
      const q = (i * this.gap - x) / (62 * s)
      if (Math.abs(q) < 3) this.speed[i] += (my * 9 - mx * q * 30) * Math.exp(-q * q) * depth
    }
    const fast = Math.hypot(mx, my)
    if (fast > 7 * s && y < level + 130 * s) {
      const count = Math.min(4, fast / (8 * s), MOST_DROPS - this.drops.length)
      for (let k = 0; k < count; k++) {
        const at = x + Math.sign(mx) * 24 * s + (random() - 0.5) * 30 * s
        this.drops.push({
          x: at,
          y: level + this.at(at) - 4,
          vx: mx * (5 + 9 * random()),
          vy: -(170 + 430 * random()) * s - Math.abs(mx) * 4,
          size: (3.5 + 6 * random() ** 2) * s,
          light: random() < 0.3,
          landed: false,
        })
      }
    }
    for (const cube of this.cubes) {
      const near = 1 - Math.hypot(cube.x - x, cube.y - y) / (78 * s)
      if (near <= 0) continue
      cube.vx += mx * 13 * near
      cube.vy += (my * 9 - Math.abs(mx) * 7) * near
      cube.spin += mx * 0.16 * near
    }
  }

  step(dt: number, level: number) {
    this.untouched += dt
    this.wave(dt)
    this.splash(dt, level)
    this.float(dt, level)
    this.busy = this.drops.length > 0 || (this.untouched < STILL_AFTER && this.stirs() > 0.8)
  }

  private wave(dt: number) {
    const { high, speed, scale } = this
    const drag = 1.05 + Math.max(0, this.untouched - CALMS_AFTER) * 0.9
    const d = dt / 2
    for (let half = 0; half < 2; half++) {
      for (let i = 0; i < COLUMNS; i++) {
        const sides = high[Math.max(0, i - 1)] + high[Math.min(COLUMNS - 1, i + 1)]
        speed[i] += (TENSION * (sides - 2 * high[i]) - LEVELLING * high[i] - drag * speed[i]) * d
      }
      let sum = 0
      for (let i = 0; i < COLUMNS; i++) {
        high[i] = clamp(high[i] + speed[i] * d, -120 * scale, 120 * scale)
        sum += high[i]
      }
      // There is always as much of it
      for (let i = 0; i < COLUMNS; i++) high[i] -= sum / COLUMNS
    }
  }

  private splash(dt: number, level: number) {
    for (const drop of this.drops) {
      drop.vy += GRAVITY * this.scale * dt
      drop.x += drop.vx * dt
      drop.y += drop.vy * dt
      if (drop.vy <= 0 || drop.y <= level + this.at(drop.x) + 8) continue
      drop.landed = true
      const { untouched } = this
      this.kick(drop.x, drop.vy * 0.015 * drop.size, 10)
      this.untouched = untouched
    }
    this.drops = this.drops.filter((d) => !d.landed && d.x > -20 && d.x < this.width + 20)
  }

  private float(dt: number, level: number) {
    const { cubes, scale: s, width } = this
    for (const cube of cubes) {
      const over = level + this.at(cube.x) + (cube.sits * 0.5 - 4) * s - cube.y
      // In the air it falls; in the drink it bobs
      cube.vy += over > 16 * s ? GRAVITY * s * dt : (over * 95 - cube.vy * 6.5) * dt
      const slope = this.slope(cube.x)
      cube.vx += (-slope * 1250 * s + (cube.homeX - cube.x) * 0.9 - cube.vx * 1.3) * dt
      const lean = Math.atan(slope) * 1.1 + cube.homeAngle - cube.angle
      cube.spin += (lean * 26 - cube.spin * 3.2) * dt
      cube.x += cube.vx * dt
      cube.y += cube.vy * dt
      cube.angle += cube.spin * dt
      const edge = cube.size * 0.4
      if (cube.x < edge || cube.x > width - edge) {
        const inward = cube.x < edge ? 1 : -1
        cube.x = clamp(cube.x, edge, width - edge)
        cube.vx = inward * Math.abs(cube.vx) * 0.5
      }
    }
    // Cubes in the same row, in front or behind, push each other apart
    cubes.forEach((a, i) => {
      for (const b of cubes.slice(0, i)) {
        if (a.index % 2 !== b.index % 2) continue
        const reach = (a.size + b.size) * 0.46
        const overlap = reach - Math.abs(b.x - a.x)
        if (overlap <= 0 || Math.abs(a.y - b.y) >= reach) continue
        const push = Math.sign(b.x - a.x || 1) * overlap * 90 * dt
        a.vx -= push
        b.vx += push
      }
    })
  }

  private stirs() {
    let most = 0
    for (let i = 0; i < COLUMNS; i++) {
      most = Math.max(most, Math.abs(this.high[i]), Math.abs(this.speed[i]) * 0.05)
    }
    for (const { vx, vy } of this.cubes) {
      most = Math.max(most, Math.abs(vx) * 0.05, Math.abs(vy) * 0.05)
    }
    return most
  }
}
