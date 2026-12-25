/** Feet that take real steps: one is down and still while the other goes. */
import type { Side } from './body'
import { clamp, ease, lerp } from './space'

interface Pace {
  /** Seconds, metres and metres up for one step. */
  seconds: number
  stride: number
  lift: number
}

export class Walker {
  /** Along the way they go, above the floor, and how far the heel is up. */
  readonly y: Record<Side, number> = { l: 0, r: 0 }
  readonly z: Record<Side, number> = { l: 0, r: 0 }
  readonly heel: Record<Side, number> = { l: 0, r: 0 }
  /** Steps still to take, and which way: 1 is forward. */
  want = 0
  way: 1 | -1 = 1
  sway = 0
  bob = 0
  private now: {
    side: Side
    time: number
    seconds: number
    from: number
    to: number
    lift: number
  } | null = null
  private next: Side = 'r'

  constructor(
    public pace: Pace,
    private readonly onLand: (hard: number) => void
  ) {}

  get middle() {
    return (this.y.l + this.y.r) / 2
  }

  private get apart() {
    return Math.abs(this.y.l - this.y.r) > 0.02
  }

  get moving() {
    return this.now !== null || this.want > 0 || this.apart
  }

  step(dt: number, hold: boolean) {
    if (!this.now && !hold && (this.want > 0 || this.apart)) this.begin()
    this.bob = 0
    let sway = 0
    if (this.now) {
      const { side, seconds, from, to, lift } = this.now
      this.now.time += dt
      const u = clamp(this.now.time / seconds, 0, 1)
      this.y[side] = lerp(from, to, ease((u - 0.1) / 0.78))
      this.z[side] = lift * Math.sin(Math.PI * u) ** 2
      this.heel[side] =
        u < 0.5
          ? 0.34 * Math.sin(Math.PI * clamp(u / 0.5, 0, 1))
          : -0.16 * Math.sin(Math.PI * clamp((u - 0.5) / 0.5, 0, 1))
      sway = -(side === 'l' ? 1 : -1) * Math.sin(Math.PI * u)
      this.bob = 0.022 * Math.sin(Math.PI * u)
      if (u >= 1) {
        this.z[side] = this.heel[side] = 0
        this.now = null
        this.onLand(lift / 0.075)
      }
    }
    this.sway += (sway - this.sway) * (1 - Math.exp(-dt * 26))
  }

  /** The next foot goes ahead of the other, or up beside it on the last step. */
  private begin() {
    const side = this.next
    const other: Side = side === 'l' ? 'r' : 'l'
    const { apart, pace } = this
    const going = this.want > 0
    if (going) this.want--
    const ahead = going && (this.want > 0 || !apart)
    this.now = {
      side,
      time: 0,
      seconds: pace.seconds * (going ? 1 : 0.92),
      from: this.y[side],
      to: ahead ? this.y[other] - this.way * pace.stride * (apart ? 1 : 0.62) : this.y[other],
      lift: pace.lift * (going ? 1 : 0.7),
    }
    this.next = other
  }
}
