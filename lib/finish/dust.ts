/**
 * The chalk a hit throws: puffs that billow out as clumps of grains, hang,
 * drift and get swept by a finger. In the air it fades; over a floor it lands
 * and lies there. There are thousands of grains to work out for every frame, so
 * they live in flat arrays and nothing is made per grain: a phone would stop to
 * clean up right on the hit.
 */
import { clamp, seeded } from './shapes'

/** How one burst is thrown. */
export interface Throw {
  /** The part of the grains it uses. */
  share: number
  puffs: number
  speed: number
  /** How far the puffs fan out, in radians. */
  spread: number
  /** The other way along the direction too. */
  bothWays: boolean
  /** How big the solid middles of the puffs are. */
  core: number
  /** Where the chalk lands, and how deep that patch of floor looks. Left out, it hangs. */
  floor?: { y: number; depth: number }
}

/** Two fists meeting. */
const BUMP: Throw = {
  share: 1,
  puffs: 22,
  speed: 800,
  spread: 0.5,
  bothWays: true,
  core: 1.15,
}

/** The solid middle of a puff, there for the first moments only. */
interface Core {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  age: number
}

const CORE_LIFE = 0.42
/** Grains get this old, in seconds. Most fade sooner. */
const GRAIN_LIFE = 8
/** Under this share of the grains it stops thinning: a hit without chalk is no hit. */
const FEW_ENOUGH = 0.4

export class ChalkDust {
  private readonly capacity: number
  private readonly vx: Float32Array
  private readonly vy: Float32Array
  private readonly size: Float32Array
  private readonly age: Float32Array
  private readonly life: Float32Array
  /** Where a grain lands. Infinity for one that hangs. */
  private readonly floor: Float32Array
  private readonly random = seeded(5)
  private used = 0
  private next = 0
  private clock = 0
  private cores: Core[] = []
  /** The share of grains a burst throws. A phone that can't keep up throws fewer. */
  private share = 1
  /** Whether any of it moved in the last step. */
  moving = false
  readonly x: Float32Array
  readonly y: Float32Array
  /** 0 for a light grain, 1 for a shaded one. */
  readonly shaded: Uint8Array

  /** `grains` is how many one hit throws; a second hit can overlap the first. */
  constructor(private readonly grains: number) {
    this.capacity = Math.round(grains * 1.7)
    const floats = () => new Float32Array(this.capacity)
    this.x = floats()
    this.y = floats()
    this.vx = floats()
    this.vy = floats()
    this.size = floats()
    this.age = floats()
    this.life = floats()
    this.floor = floats()
    this.shaded = new Uint8Array(this.capacity)
  }

  /** Throws the chalk along `direction` from x, y. */
  burst(x: number, y: number, direction: number, scale: number, how: Throw = BUMP) {
    const { random } = this
    const { puffs, spread, speed: pace, floor } = how
    for (let puff = 0; puff < puffs; puff++) {
      const off = (random() + random() - 1) * spread * 2
      const angle = direction + (how.bothWays && puff % 2 ? Math.PI : 0) + off
      const speed =
        pace *
        (0.18 + 0.95 * Math.sqrt(puff / puffs) * (0.75 + 0.4 * random())) *
        (1 - Math.abs(off) * 0.25) *
        scale
      const px = Math.cos(angle) * speed
      const py = Math.sin(angle) * speed
      const width = (34 + pace * 0.11 * (0.5 + random())) * scale
      this.cores.push({
        x,
        y,
        vx: px,
        vy: py,
        r: (13 + 15 * random()) * scale * how.core,
        age: 0,
      })
      const grains = (this.grains * how.share * this.share) / puffs
      const count = Math.round(grains * (0.6 + 0.8 * random()))
      for (let i = 0; i < count; i++) {
        const grain = this.throwGrain(x, y, px, py, width, scale)
        // Thickest in the middle of the patch and thinner toward its edges
        const deep = (random() + random() + random()) * 0.75 - 0.6
        this.floor[grain] = floor ? floor.y + floor.depth * deep : Infinity
      }
    }
  }

  private throwGrain(
    x: number,
    y: number,
    px: number,
    py: number,
    width: number,
    scale: number
  ): number {
    const { random } = this
    const angle = random() * Math.PI * 2
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    // 0 in the middle of the puff, 1 at its edge
    const out = Math.pow(random(), 0.62)
    const push = out * width * 1.5
    const along = 0.86 + 0.2 * random()
    const i = this.next
    this.next = (i + 1) % this.capacity
    this.used = Math.max(this.used, i + 1)
    this.x[i] = x + cos * 7 * scale
    this.y[i] = y + sin * 7 * scale
    this.vx[i] = px * along + cos * push
    this.vy[i] = py * along + sin * push
    this.size[i] = (0.42 + 0.55 * random() + (random() < 0.05 ? 0.8 : 0)) * scale * 1.05
    this.age[i] = 0
    this.life[i] = GRAIN_LIFE * (0.5 + 0.65 * random()) * (1 - 0.25 * out)
    this.shaded[i] = (sin > 0.25 && random() < 0.62) || random() < 0.1 ? 1 : 0
    return i
  }

  /** A finger at x, y that moved by dx, dy in `dt` seconds pushes the grains near it. */
  sweep(x: number, y: number, dx: number, dy: number, radius: number, dt: number) {
    const seconds = Math.max(dt, 0.008)
    const fx = clamp(dx / seconds, -1900, 1900)
    const fy = clamp(dy / seconds, -1900, 1900)
    const aside = (Math.abs(fx) + Math.abs(fy)) * 0.22
    for (let i = 0; i < this.used; i++) {
      if (this.age[i] >= this.life[i]) continue
      const ax = this.x[i] - x
      const ay = this.y[i] - y
      const far = (ax * ax + ay * ay) / (radius * radius)
      if (far > 1) continue
      const k = (1 - far) * (1 - far)
      const length = Math.hypot(ax, ay) || 1
      this.vx[i] += (fx * 0.5 + (ax / length) * aside - this.vx[i] * 0.35) * k
      this.vy[i] += (fy * 0.5 + (ay / length) * aside - this.vy[i] * 0.35) * k
      // Chalk on the floor is kicked up
      if (this.floor[i] !== Infinity) this.vy[i] -= Math.abs(fx) * 0.17 * k
    }
  }

  /** Moves everything on by `dt` seconds. False once no chalk is moving any more. */
  step(dt: number): boolean {
    this.clock += dt
    const { clock, x, y, vx, vy, age, life, floor } = this
    const drag = Math.exp(-dt * 4.3)
    const rub = Math.exp(-dt * 9)
    let live = false
    let moving = false
    for (let i = 0; i < this.used; i++) {
      if (age[i] >= life[i]) continue
      live = true
      const lands = floor[i] !== Infinity
      if (lands && y[i] >= floor[i] && vy[i] >= -6) {
        // It slides to a stop and stays: only the air wears chalk away
        y[i] = floor[i]
        vy[i] = 0
        vx[i] *= rub
        if (Math.abs(vx[i]) > 3) {
          x[i] += vx[i] * dt
          moving = true
        }
        continue
      }
      moving = true
      const gx = x[i]
      const gy = y[i]
      // On air that is never quite still, it sinks slowly, or falls if there is a floor
      const sink = lands ? 300 : 18 + Math.cos(gx * 0.019 - clock * 0.7 + (i % 5) * 0.3) * 26
      if (!lands) age[i] += dt
      vx[i] = vx[i] * drag + Math.sin(gy * 0.021 + clock * 0.9 + (i % 7) * 0.3) * 30 * dt
      vy[i] = vy[i] * drag + sink * dt
      x[i] = gx + vx[i] * dt
      y[i] = gy + vy[i] * dt
    }
    if (!live) this.used = this.next = 0
    for (const core of this.cores) {
      core.age += dt
      core.x += core.vx * dt
      core.y += core.vy * dt
      core.vx *= drag * 0.97
      core.vy *= drag * 0.97
    }
    this.cores = this.cores.filter((core) => core.age < CORE_LIFE)
    this.moving = moving || this.cores.length > 0
    return this.moving
  }

  /** Drops a third of the chalk, now and in later hits, until little enough is left. */
  thin() {
    if (this.share < FEW_ENOUGH) return
    this.share *= 2 / 3
    let live = 0
    for (let i = 0; i < this.used; i++) {
      if (this.age[i] < this.life[i] && live++ % 3 === 0) this.age[i] = this.life[i]
    }
  }

  /** Moves the whole cloud, when the screen changes size under it. */
  shift(dx: number, dy: number) {
    for (let i = 0; i < this.used; i++) {
      this.x[i] += dx
      this.y[i] += dy
      this.floor[i] += dy
    }
    for (const core of this.cores) {
      core.x += dx
      core.y += dy
    }
  }

  /** Every grain still showing, with half its width. It shrinks away at the end of its life. */
  eachGrain(visit: (index: number, half: number) => void) {
    for (let i = 0; i < this.used; i++) {
      if (this.age[i] >= this.life[i]) continue
      const spent = this.age[i] / this.life[i]
      const half = this.size[i] * (spent > 0.6 ? 1 - (spent - 0.6) / 0.4 : 1)
      if (half >= 0.25) visit(i, half)
    }
  }

  /** The solid middles of the newest puffs: they swell, then fall apart. */
  eachCore(visit: (x: number, y: number, radius: number) => void) {
    for (const core of this.cores) {
      const k = core.age / CORE_LIFE
      const swell = k < 0.25 ? 0.5 + 2.6 * k : 1.15 * (1 - (k - 0.25) / 0.75) ** 0.7
      if (core.r * swell >= 0.6) visit(core.x, core.y, core.r * swell)
    }
  }
}
