/**
 * Swimming and running: held, they get faster on the spot; let go, they are off, out at one side
 * of the screen and in at the other.
 */
import { clamp, lerp, smooth, type Pen, type Point } from '../../boardInk'
import { seeded } from '../../finish/shapes'
import { strokeInk, type StreakColors } from '../ink'
import type { CycleMove } from '../moves'
import { STILL, type Moment } from '../play'
import { AthleteToy, type AthleteSetting } from './athleteToy'
import { TAP_SECONDS } from './toy'

/** The course and the lane look the same again after this many metres. */
const COURSE = 5.3
/** A tap lets go with this much. */
const LEAST = 0.1

type Step = 'waiting' | 'winding' | 'going'

export class LapToy extends AthleteToy {
  protected readonly flares = 1.4
  private phase: Step = 'waiting'
  private distance = 0
  private ahead = 0
  /** Against an easy pace. */
  private speed = 0
  private heldFor = 0
  private next = false
  private trip = { from: 0, length: 0, laps: 0, seconds: 1, time: 0 }

  constructor(
    setting: AthleteSetting,
    private readonly film: CycleMove
  ) {
    super(setting, STILL)
    this.splashes = film.water
  }

  protected get act(): Moment {
    const { distance, ahead, speed } = this
    return { ...STILL, distance, ahead, speed }
  }
  protected get idle(): boolean {
    return this.phase === 'waiting'
  }
  protected get middle(): Point {
    const { picture } = this.setting
    const [x, y] = picture.under(this.act)
    return [x, y - (this.film.water ? 6 : 0.8 * picture.metre)]
  }
  protected get flight() {
    const { picture } = this.setting
    return { x: picture.spot(this.act) * picture.metre, y: 0, turn: 0 }
  }
  private get pace(): number {
    return this.film.metres / this.film.seconds
  }

  protected grab(): void {
    // Only somebody running across the screen can't be held until they are back
    if (this.ahead) return
    this.phase = 'winding'
    this.heldFor = 0
  }

  protected release(): void {
    if (this.phase === 'going') {
      this.next = true
      this.warm(1)
    } else this.go(Math.max(LEAST, this.charge))
  }

  protected drop(): void {
    if (this.phase === 'winding') this.go(LEAST)
  }

  private go(force: number): void {
    const { film, distance } = this
    this.force = force
    this.phase = 'going'
    this.warm(1 + 8 * force)
    const laps = force < 0.3 ? 0 : force < 0.75 ? 1 : 2
    // It ends where the course and the stride both began
    const round = film.water ? film.metres : COURSE
    let length = Math.ceil((distance + 0.01) / round) * round - distance + round
    if (!laps && length < round * 1.15) length += round
    length += laps * this.setting.picture.lap
    this.trip = {
      from: distance,
      length,
      laps,
      seconds: (2.1 * length) / (this.pace * (1.7 + 2 * force)),
      time: 0,
    }
    if (force > 0.18) this.land(3 * force, 0.012 + 0.1 * force)
    else {
      this.flare = 0.5
      this.squashing = 1.2
      this.setting.felt(false)
    }
  }

  protected step(dt: number): void {
    const { finger, strides: before } = this
    const want: [number, number] = [0, 0]
    if (finger && this.phase === 'winding') {
      this.heldFor += dt
      if (this.heldFor > TAP_SECONDS) this.windUp(dt)
      this.speed = lerp(this.speed, 0.7 + 2.3 * this.charge, 1 - Math.exp(-dt * 7))
      this.distance += this.speed * this.pace * dt
      const [dx, dy] = [finger.x - finger.from[0], finger.y - finger.from[1]]
      const far = Math.hypot(dx, dy) || 1
      const lean = (34 * (1 - Math.exp(-far / 80))) / far
      want[0] = dx * lean
      want[1] = Math.min(0, dy * lean)
    }
    const share = 1 - Math.exp(-dt * (this.phase === 'going' ? 26 : 16))
    this.pull = [lerp(this.pull[0], want[0], share), lerp(this.pull[1], want[1], share)]
    if (this.phase === 'going') this.travel(dt)
    // Each step or stroke, on the spot or on the way
    if (this.strides > before) this.sounds(0.8 + 0.8 * this.speed)
  }

  /** How many steps or strokes they have taken: two to a cycle. */
  private get strides(): number {
    return Math.floor((2 * this.distance) / this.film.metres)
  }

  private travel(dt: number): void {
    const { trip } = this
    trip.time += dt
    const share = clamp(trip.time / trip.seconds)
    const done = 1 - (1 - share) ** 2.1
    const before = this.distance
    this.distance = trip.from + trip.length * done
    this.ahead = trip.laps * this.setting.picture.lap * smooth(done / 0.94)
    const speed = (this.distance - before) / dt / this.pace
    this.speed = lerp(this.speed, speed, 1 - Math.exp(-dt * 14))
    if (share < 1) return
    this.distance = this.ahead = this.speed = 0
    this.phase = 'waiting'
    this.squashing = 0.5
    this.settle()
    this.finish(this.next)
    if (this.finger) this.grab()
    if (!this.next) return
    this.next = false
    this.go(LEAST)
  }

  protected blows(): Point[] {
    return this.setting.picture.leads(this.act)
  }

  protected drawMore(pen: Pen, colors: StreakColors): void {
    if (this.speed <= 1.2) return
    // The air goes by
    const { width, height } = this.setting.box
    const random = seeded(Math.floor(this.t * 12) + 5)
    for (let i = 0; i < Math.round(this.speed * 3); i++) {
      const y = random() * height * 0.7 + 8
      const x = random() * width
      strokeInk(
        pen,
        [
          [x, y],
          [x - 30 - (40 * random() * this.speed) / 2, y],
        ],
        1.6,
        i + 4,
        colors.words,
        colors,
        { alpha: 0.35, taper: 12 }
      )
    }
  }
}
