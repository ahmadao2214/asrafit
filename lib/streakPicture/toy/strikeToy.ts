/**
 * One strike: pull the foot, the bell or the bar back along the way it came and let go. A press
 * winds them up without pulling, and a tap does it once more.
 */
import { clamp, lerp, rgba, type Pen, type Point } from '../../boardInk'
import { seeded } from '../../finish/shapes'
import type { StreakColors } from '../ink'
import { MOVE_FPS, type StrikeMove } from '../moves'
import { STILL, type Moment } from '../play'
import { AthleteToy, type AthleteSetting } from './athleteToy'
import { HEAT, drawRays, leap } from './effects'
import { TAP_POINTS, TAP_SECONDS } from './toy'

/** These turn round and do it from the other side, every second tap. */
const TURNS: ReadonlySet<string> = new Set(['roundhouse', 'double_leg_lift', 'block_start'])
/** Taps that can wait their turn. */
const MOST_WAITING = 2
/** Seconds the blow's own marks show. */
const MARKS = 0.32

/** `held` follows the finger, `wound` goes back by itself, `going` is on its way to the blow. */
type Step = 'standing' | 'held' | 'wound' | 'going'

export class StrikeToy extends AthleteToy {
  protected readonly flares = 1.7
  private phase: Step = 'standing'
  private frame: number
  /** Frames for each recorded one. */
  private speed = 1
  private strength = 0
  private waiting = 0
  private pause = 0
  /** Seconds a finger has only pressed. */
  private heldFor = 0
  private taps = 0
  /** Where the finger holds them: the lead's places, frame by frame. */
  private path: readonly Point[] = []
  private grip: Point = [0, 0]
  private pulling: [number, number] = [0, 0]
  private struck = MARKS

  constructor(
    setting: AthleteSetting,
    private readonly film: StrikeMove
  ) {
    super(setting, { ...STILL, frame: film.last })
    this.frame = this.home
  }

  private get out(): boolean {
    return this.setting.look.fire === 'out'
  }
  /** With the fire out they wait where the move begins. */
  private get home(): number {
    return this.out ? 0 : this.film.last
  }

  protected get act(): Moment {
    return { ...STILL, frame: this.frame }
  }
  protected get idle(): boolean {
    return this.phase === 'standing' && !this.waiting && !this.pause
  }
  protected get middle(): Point {
    return this.setting.picture.leads(this.shown)[0]
  }
  private get shown(): Moment {
    return { ...this.act, playing: true }
  }

  private placesOf(): Point[][] {
    const { picture } = this.setting
    const { film } = this
    const at = (frame: number): Moment => ({ ...STILL, frame, playing: true })
    const frames = Array.from({ length: film.last + 1 }, (_, frame) => at(frame))
    // A sprinter is held by the body: nothing of theirs leads
    if (film.leads[0] === 'ground') return [frames.map((each) => picture.body(each, 'pelvis'))]
    return film.leads.map((_, i) => frames.map((each) => picture.leads(each)[i]))
  }

  protected grab(): void {
    const { finger, frame } = this
    if (!finger) return
    this.heldFor = 0
    const at = Math.round(frame)
    const far = (path: readonly Point[]) =>
      Math.hypot(path[at][0] - finger.x, path[at][1] - finger.y)
    this.path = this.placesOf().reduce((best, path) => (far(path) < far(best) ? path : best))
  }

  protected release(tap: boolean): void {
    const { phase, charge, frame, film } = this
    if (phase === 'held' || (phase === 'wound' && !tap)) {
      const back = 1 - frame / film.last
      this.phase = 'standing'
      if (back <= 0.12) {
        // Only just too long for a tap
        if (phase === 'wound') return this.tapped()
        if (Math.hypot(...this.pull) > 14) this.warm(0.7)
        return
      }
      this.strike(1.1 + 0.8 * charge, back * 0.4 + 3 * charge, charge)
      this.warm(1 + 8 * charge)
      this.setting.felt(charge > 0.5)
      this.setting.hit('air', 1 + 3 * charge)
      return
    }
    this.tapped()
  }

  private tapped(): void {
    this.warm(1)
    this.setting.felt(false)
    if (this.phase === 'going') this.waiting = Math.min(MOST_WAITING, this.waiting + 1)
    else this.again()
  }

  protected drop(): void {
    if (this.phase !== 'going') this.strike(1, 0, 0)
  }

  private strike(speed: number, strength: number, force: number): void {
    this.phase = 'going'
    this.speed = speed
    this.strength = strength
    this.force = force
  }

  /** Once more from the start. */
  private again(): void {
    const share = clamp(this.heat / HEAT)
    if (TURNS.has(this.film.clip) && this.taps++) this.flipped = !this.flipped
    this.pause = 0
    this.frame = 0
    this.pull = [0, 0]
    this.pulling = [0, 0]
    this.strike(1 + 0.75 * share, 0.25 + 0.75 * share, 0.2 * share * share)
  }

  protected step(dt: number): void {
    const { film, finger } = this
    this.struck += dt
    if (finger && this.phase !== 'going') this.follow(dt)
    if (this.phase !== 'held') this.springBack(dt)
    if (this.phase === 'going') {
      this.frame += dt * MOVE_FPS * this.speed
      if (this.frame < film.last) return
      this.frame = film.last
      this.phase = 'standing'
      this.struck = 0
      this.land(this.strength, 0.012 + 0.15 * this.force)
      this.finish(this.waiting > 0)
      if (!this.waiting) return
      this.waiting--
      this.pause = 0.11
    } else if (this.pause) {
      this.pause = Math.max(0, this.pause - dt)
      if (!this.pause && this.phase === 'standing') this.again()
    } else if (this.phase === 'standing' && !finger && this.frame !== this.home) {
      // Either way they are there before the fire has died down.
      // Let go near the end they stand up again; with the fire out they go back to waiting
      const by = dt * MOVE_FPS
      if (!this.out) this.frame = Math.min(this.home, this.frame + by)
      else if (this.struck > 0.9) this.frame = Math.max(0, this.frame - by)
    }
  }

  private follow(dt: number): void {
    const { film, finger, path } = this
    if (!finger) return
    this.heldFor = this.phase === 'standing' ? this.heldFor + dt : 0
    if (this.phase !== 'held' && finger.moved >= TAP_POINTS) {
      this.phase = 'held'
      this.charge = 0
      this.pause = this.waiting = 0
      const [x, y] = path[Math.round(this.frame)]
      this.grip = [x - finger.x, y - finger.y]
    }
    if (this.phase === 'standing' && this.heldFor > TAP_SECONDS) {
      this.phase = 'wound'
      this.pause = this.waiting = 0
      this.heldFor = 0
    }
    if (this.phase === 'wound') {
      this.frame = Math.max(0, this.frame - dt * MOVE_FPS * 2.3)
      if (this.frame === 0) this.windUp(dt)
      return
    }
    if (this.phase !== 'held') return
    const heavy = film.clip === 'clean_and_jerk'
    const want: Point = [finger.x + this.grip[0], finger.y + this.grip[1]]
    const now = Math.round(this.frame)
    const most = heavy ? 16 : 8
    let best = now
    let least = Infinity
    for (let i = Math.max(0, now - most); i <= Math.min(film.last, now + most); i++) {
      const cost = Math.hypot(path[i][0] - want[0], path[i][1] - want[1]) + Math.abs(i - now) * 0.35
      if (cost >= least) continue
      least = cost
      best = i
    }
    this.frame += (best - this.frame) * (1 - Math.exp(-dt * (heavy ? 13 : 24)))
    // Off its path they are only leaned on, less and less
    const [x, y] = path[Math.round(this.frame)]
    const [ex, ey] = [want[0] - x, want[1] - y]
    const far = Math.hypot(ex, ey) || 1
    const lean = 46 * (1 - Math.exp(-far / 90))
    const share = 1 - Math.exp(-dt * 22)
    this.pull = [
      lerp(this.pull[0], (ex / far) * lean, share),
      Math.min(0, lerp(this.pull[1], (ey / far) * lean, share)),
    ]
    this.pulling = [0, 0]
    if (this.frame <= Math.max(1.2, film.last * 0.45)) this.windUp(dt)
    else this.charge = Math.max(0, this.charge - dt * 2)
  }

  private springBack(dt: number): void {
    for (let i = 0; i < 3; i++) {
      for (const axis of [0, 1] as const) {
        const by = dt / 3
        this.pulling[axis] += (-520 * this.pull[axis] - 13 * this.pulling[axis]) * by
        this.pull[axis] += this.pulling[axis] * by
      }
    }
  }

  protected blows(): Point[] {
    return this.setting.picture.leads(this.shown)
  }

  protected drawMore(pen: Pen, colors: StreakColors): void {
    if (this.struck >= MARKS) return
    const left = 1 - this.struck / MARKS
    for (const at of this.blows()) {
      if (this.film.leads[0] !== 'ground') {
        drawRays(pen, at, left * clamp(0.25 + this.strength), colors)
        continue
      }
      // Dust off the blocks
      const random = seeded(this.taps + 5)
      pen.fillStyle = rgba(colors.words, left * 0.8)
      for (let i = 0; i < 16; i++) {
        const far = leap(1 - left) * (20 + 54 * random())
        const angle = Math.PI * (1 + 0.45 * random())
        pen.beginPath()
        pen.arc(
          at[0] + Math.cos(angle) * far,
          at[1] + 4 + Math.sin(angle) * far * 0.6,
          0.8 + 1.4 * random(),
          0,
          Math.PI * 2
        )
        pen.fill()
      }
    }
  }
}
