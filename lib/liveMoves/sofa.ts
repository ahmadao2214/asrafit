/** A sofa with an athlete at each end. It keeps getting longer. */
import { Act, type Camera, type Fire, type LetGo } from './act'
import { Body, SIDES, type Side } from './body'
import {
  ARM,
  CUSHION_HALF,
  CUSHION_TOP,
  LEGS,
  SEAT,
  armMesh,
  cushionMesh,
  seatMesh,
} from './sofaArt'
import {
  Spring,
  add,
  clamp,
  ease,
  lerp,
  mix,
  mul,
  sat,
  smooth,
  sub,
  unit,
  type Frame,
  type Vec3,
} from './space'
import { Walker } from './walker'

/** The most seats it shows. */
export const MOST_SEATS = 10
/** How many it has while nobody lifts it. */
const RESTING_SEATS = 4
/** How high its bottom is carried, the lowest they go with it, and the highest it is thrown. */
const CARRIED = 0.8
const LOWEST = 0.31
const HIGHEST = 1.95
/** From its bottom to over its back, and what the picture shows under the floor. */
const BACK_HEIGHT = 1.1
const UNDER_FLOOR = 0.42
const FIRST_CUSHION = MOST_SEATS
const FAR_ARM = 2 * MOST_SEATS
const NEAR_ARM = FAR_ARM + 1
export const SOFA_BONES = NEAR_ARM + 1

interface Seat {
  /** A cushion in the air: how high, how fast, how far round and how fast it turns. */
  up: number
  v: number
  turn: number
  spin: number
  /** 0 to 1: how much of the seat is there. */
  here: number
}

/** 0 for the athlete whose pose leads, 1 for the one at the other end. */
type Who = 0 | 1

export class Sofa extends Act {
  override readonly floorTurns = true
  private readonly height = new Spring(CARRIED)
  private readonly sag = new Spring()
  private readonly length = new Spring(1)
  private readonly tip = new Spring()
  private readonly pull = new Spring()
  /** 0 on their feet, 1 on the cushions. */
  private readonly sitting = new Spring()
  private air = 0
  private rising = 0
  /** How fast they walk, for the camera. */
  private speed = 0
  /** Seconds they still hold it over their heads. */
  private top = 0
  private readonly seats: Seat[] = Array.from({ length: MOST_SEATS }, () => ({
    up: 0,
    v: 0,
    turn: 0,
    spin: 0,
    here: 0,
  }))
  private readonly walk = new Walker({ seconds: 0.3, stride: 0.3, lift: 0.07 }, (hard) => {
    this.sag.v += 0.22 * hard
    this.bounce(0.55 * hard)
    this.stage.feel()
  })

  parts() {
    const seats = [0, 1, 2].map(seatMesh)
    const cushions = [0, 1, 2].map(cushionMesh)
    const arm = armMesh()
    return [
      ...this.seats.flatMap((_, k) => [
        { mesh: seats[k % 3], bone: k },
        { mesh: cushions[k % 3], bone: FIRST_CUSHION + k },
      ]),
      { mesh: arm, bone: FAR_ARM },
      { mesh: arm, bone: NEAR_ARM },
    ]
  }

  private get count() {
    return this.weeks || RESTING_SEATS
  }
  private get half() {
    return (this.length.x * SEAT) / 2
  }

  reset(weeks: number) {
    this.weeks = weeks
    this.script = []
    this.trace = []
    this.press = -1
    this.size = this.sizeOf(weeks)
    for (const s of [this.sag, this.tip, this.pull, this.height, this.length, this.sitting]) {
      s.x = s.v = 0
    }
    this.height.x = weeks ? CARRIED : LEGS
    this.length.x = this.count
    this.sitting.x = weeks ? 0 : 1
    this.air = this.rising = this.speed = this.top = this.walk.want = 0
    this.seats.forEach((seat, k) => {
      seat.here = k < this.count ? 1 : 0
      seat.up = seat.v = seat.turn = seat.spin = 0
    })
    this.stand(120, 1 / 120)
  }

  /** They get up and lift it: one seat long. */
  getUp() {
    this.weeks = 1
    this.stage.blaze = 1
    // The one seat left is as long as the sofa was: the others would only show through it
    this.seats.forEach((seat, k) => {
      if (k > 0) seat.here = 0
    })
  }

  /** A new seat drops in from above. */
  private drop(k: number) {
    Object.assign(this.seats[k], { here: 1, up: 0.95, v: -0.5, turn: 0.5, spin: -1.4 })
  }

  private bounce(v: number) {
    this.seats.forEach((seat, k) => {
      if (!seat.here || seat.up >= 0.02) return
      seat.v = v * (0.8 + (0.4 * ((k * 7) % 5)) / 4)
      seat.up = 1e-3
    })
  }

  private get dip() {
    const { x: long } = this.length
    return clamp(0.013 * (long - 1) + this.sag.x * (0.25 + 0.075 * long), -0.25, 0.42)
  }

  /** The bottom of the sofa at `y` along it: it hangs in the middle. */
  private line(y: number): Vec3 {
    const u = y / (this.half + ARM)
    const hang = this.out ? 0 : this.dip * (1 - u * u)
    return [0, y, this.height.x + this.air + this.tip.x * 0.32 * u - hang]
  }

  /** One of the two. Everything is worked out as if they faced the sofa from +y. */
  private athlete(who: Who): Body {
    const { walk: feet, time: t } = this
    const way = who ? -1 : 1
    const middle = feet.middle
    const reach = this.half + 2 * ARM
    const shake =
      this.shake * (0.011 * Math.sin(t * 79 + who) + 0.008 * Math.sin(t * 127 + 2 * who))
    const grip = this.height.x + this.tip.x * 0.32 * way
    const low = sat((CARRIED - grip) / (CARRIED - LOWEST))
    const high = smooth(CARRIED + 0.1, 1.75, grip)
    const pull = this.pull.x * way
    const load = sat((this.length.x - 1) / 9)
    // Down they go: a hop over the arm of it, and onto the cushions
    const down = ease(sat(this.sitting.x))
    const hop = 0.42 * Math.sin(Math.PI * down)
    const turn = lerp(who ? Math.PI : 0, who ? 1.5 * Math.PI : -Math.PI / 2, down)
    if (down > 0.5) return this.seated(who, down, hop, turn)

    const back = 0.31 + 0.1 * low + 0.08 * load + 0.26 * Math.max(0, pull) - 0.02 * high
    const lean = 0.06 + 0.72 * low - 0.02 * high
    const crouch = clamp(0.94 - (grip + 0.555 - 0.475 * Math.cos(lean)), 0.02 * load, 0.42)
    const b = new Body(
      [0, back + 0.14 * low, 0.94 - crouch + feet.bob + this.air + 0.02 * high - 0.41 * down + hop],
      {
        pitch: lean - 0.06 * load * (1 - low) - 0.28 * Math.max(0, pull) + 0.2 * Math.max(0, -pull),
        bank: 0.05 * feet.sway * way + shake,
        chest: shake,
        arch: -0.05 + 0.03 * high,
      }
    )
    b.gaze(0, lerp(0.12, 0.1, low) - 0.55 * high, 0)
    const lifted = smooth(0, 0.2, this.air)
    for (const [side, s] of SIDES) {
      const other: Side = side === 'l' ? 'r' : 'l'
      const foot = who ? other : side
      const off = (feet.y[foot] - middle) * way
      const ahead = side === 'l' ? -0.09 : 0.13
      b.stand(
        side,
        [
          (0.17 + 0.06 * low) * s,
          back + 0.1 + ahead + off,
          feet.z[foot] + this.air + hop + 0.2 * down,
        ],
        feet.heel[foot] * way * 0.8 +
          0.55 * lifted +
          0.3 * high * (1 - lifted) +
          (side === 'r' ? 0.18 * load : 0),
        0.28 * s,
        [0.4 * s, -1, 0]
      )
      if (down > 0.03) {
        b.armAlong(
          side,
          {
            upper: [0.3, -0.15, -0.94],
            fore: [0.05, -0.85, -0.5],
            hand: [0, -0.85, -0.5],
            palm: [-0.6, 0, -0.7],
          },
          0.4,
          b.chest
        )
        continue
      }
      // Under the arm of it: fingers beneath, and all the way up it stays on the palms
      const over = smooth(CARRIED + 0.08, CARRIED + 0.5, grip)
      const hold: Vec3 = [0.25 * s, 0.03, grip + this.air]
      b.reach(
        side,
        add(hold, mix([0, 0.012, 0.062], [0, 0.05, -0.06], over)),
        unit([s * lerp(0.35, 0.8, high), 0.9 - 0.9 * high, lerp(-0.3, -0.55, high)]),
        unit(mix([0, -0.35, -0.94], [0, -0.8, 0.4], over)),
        unit(mix([0, -0.94, 0.35], [0, -0.3, 1], over)),
        lerp(0.95, 0.35, over),
        0.95
      )
    }
    if (down <= 0.001) return b.spin(who ? Math.PI : 0, [0, 0], [0, middle + way * reach])
    const { pelvis } = b.joints
    return b.spin(
      turn,
      [0, pelvis[1]],
      [-0.06 * down, middle + way * lerp(reach + pelvis[1], 0.36, down)]
    )
  }

  /** Nobody is moving this today. */
  private seated(who: Who, down: number, hop: number, turn: number): Body {
    const way = who ? -1 : 1
    const up = 1 - down
    const b = new Body([0, 0, LEGS + CUSHION_TOP + 0.13 + 0.41 * up + hop], {
      pitch: 0.1 + 0.1 * who,
      chest: 0.05 * way,
      arch: -0.1,
    })
    b.gaze(0.18 * way, 0.36, 0)
    for (const [side, s] of SIDES) {
      b.stand(
        side,
        [0.14 * s, -0.5 + 0.3 * up - 0.06 * who * s, hop + 0.2 * up],
        0.5 * up,
        0.16 * s,
        [0.2 * s, -1, 0.3]
      )
      b.armAlong(
        side,
        {
          upper: [0.14, -0.52, -0.84],
          fore: [-0.22, -0.92, -0.32],
          hand: [-0.28, -0.8, -0.5],
          palm: [-0.5, 0.1, -0.8],
        },
        0.4,
        b.chest
      )
    }
    const beside = lerp(this.half + 2 * ARM + 0.38, 0.36, down)
    return b.spin(turn, [0, 0], [-0.06 * down, this.walk.middle + way * beside])
  }

  protected body() {
    return this.athlete(0)
  }
  override partner() {
    return this.athlete(1)
  }

  protected move(dt: number) {
    const held = this.press >= 0 && !this.out
    const { charge, finger, height, walk } = this
    const along = finger ? finger[1] : 0
    const was = walk.middle
    walk.step(dt, this.air > 0 || this.out || (held && !finger))
    this.speed += ((walk.middle - was) / -dt - this.speed) * (1 - Math.exp(-dt * 8))
    this.lift(dt, held)
    if (height.x < LOWEST - 0.05 && !this.out && this.sitting.x < 0.3) {
      height.x = LOWEST - 0.05
      height.v = Math.max(0, height.v)
    }
    this.sag.to(held && !finger ? 0.35 * charge : 0, 210, 7, dt)
    this.tip.to(clamp(-along * 0.9, -0.9, 0.9), 130, 11, dt)
    this.pull.to(clamp(-along * 0.8, -0.7, 0.7), 130, 13, dt)
    this.sitting.to(this.out ? 1 : 0, 55, 14, dt)
    this.length.to(this.count, this.length.x < this.count ? 150 : 70, 17, dt)
    if (this.air > 0 || this.rising > 0) this.fall(dt)
    this.dropCushions(dt)
  }

  /** Up, down and held: thrown up it goes as far as it was thrown; coming down, they catch it. */
  private lift(dt: number, held: boolean) {
    const { charge, finger, height } = this
    if (height.v > 0.8 && !held) {
      height.v -= 9.81 * dt
      height.x += height.v * dt
      if (height.x > HIGHEST) {
        height.x = HIGHEST
        height.v *= 0.2
      }
      return
    }
    if (this.top > 0) {
      this.top -= dt
      height.to(1.93, 200, 24, dt)
      return
    }
    if (finger) {
      height.to(this.out ? LEGS : clamp(CARRIED + 1.5 * finger[2], LOWEST, HIGHEST), 170, 20, dt)
    } else if (held) height.to(lerp(CARRIED, LOWEST, smooth(0, 0.42, charge)), 60, 14, dt)
    else height.to(this.out ? LEGS : CARRIED, 55, 11.5, dt)
  }

  private fall(dt: number) {
    this.rising -= 9.81 * dt
    this.air += this.rising * dt
    if (this.air > 0) return
    const hit = -this.rising
    this.air = this.rising = 0
    this.sag.v += 0.8 * hit
    this.height.v -= 0.5 * hit
    this.bounce(0.5 * hit)
    this.stage.shudder(2 * hit)
    this.stage.feel()
    for (const way of [1, -1]) {
      this.stage.burst(
        [0, this.walk.middle + way * (this.half + 0.5), 0.04],
        Math.round(3 * hit),
        0.5 * hit,
        [0, way * 0.5, 0.4]
      )
    }
  }

  private dropCushions(dt: number) {
    this.seats.forEach((seat, k) => {
      if (k >= this.count) {
        // One seat too many falls away
        if (!seat.here) return
        seat.v -= 9.81 * dt
        seat.up += seat.v * dt
        seat.here = Math.max(0, seat.here - 5 * dt)
        return
      }
      seat.here = Math.min(1, seat.here + 6 * dt)
      if (seat.up <= 0 && seat.v <= 0) return
      seat.v -= 9.81 * dt
      seat.up += seat.v * dt
      seat.turn += seat.spin * dt
      if (seat.up > 0) return
      const hit = -seat.v
      seat.up = seat.v = seat.turn = seat.spin = 0
      if (hit <= 1.2) return
      this.sag.v += 0.1 * hit
      const at = this.line((k - (this.length.x - 1) / 2) * SEAT)
      const seatTop = CUSHION_TOP - CUSHION_HALF + 0.1
      this.stage.burst(add(at, [-0.1, this.walk.middle, seatTop]), 4, 0.5)
    })
  }

  /** Up over their heads, the harder the higher, and the cushions leave it. */
  private heave(hard: number) {
    this.hot(1 + 7 * hard)
    this.stage.blaze = 0.5 + 1.1 * hard
    this.stage.freeze(0.01 + 0.09 * hard)
    this.stage.feel(true)
    this.height.v = 1.9 + 4.3 * hard
    this.top = hard > 0.35 ? 0.25 + 0.75 * hard : 0
    this.rising = 0.5 + 1.5 * hard
    this.air = 1e-4
    this.sag.v += 1.2 + 1.6 * hard
    this.after(0.16 + 0.1 * hard, () =>
      this.seats.forEach((seat, k) => {
        if (!seat.here || k >= this.count) return
        const arc = Math.sin((Math.PI * (k + 0.5)) / this.count)
        seat.v = (1.3 + 2.1 * hard) * (0.75 + 0.45 * arc)
        seat.up = Math.max(seat.up, 1e-3)
        seat.turn = 0
        // Whole turns, so each lands the right way up
        const seconds = (2 * seat.v) / 9.81
        const turns = hard > 0.3 ? Math.round(1 + hard) : 0
        seat.spin = ((k % 2 ? 1 : -1) * 2 * Math.PI * turns) / seconds
      })
    )
  }

  protected letGo({ charge }: { charge: number }, { tap, vx, vy }: LetGo) {
    if (this.out) {
      if (!tap) return
      this.hot(1)
      this.bounce(1.1)
      return
    }
    if (tap) return this.stepOn()
    const speed = Math.hypot(vx, vy)
    if (speed > 350) this.flicked(this.stage.toWorld(vx, vy), speed)
    else this.hot(0.5)
    if (charge > 0.05) this.heave(charge)
  }

  /** A step, and quicker ones the more there are. */
  private stepOn() {
    this.hot(1)
    const hurry = sat(this.heat / 7)
    this.walk.way = 1
    this.walk.pace = { seconds: lerp(0.3, 0.2, hurry), stride: 0.3, lift: 0.07 }
    this.walk.want = Math.min(4, this.walk.want + 1)
    this.bounce(0.9 + 0.9 * hurry)
    this.sag.v += 0.5
    this.stage.blaze = Math.max(this.stage.blaze, 0.35 + 0.4 * hurry)
    this.stage.feel()
  }

  private flicked([, along, up]: Vec3, speed: number) {
    const fast = Math.abs(along)
    if (fast > 0.8 && fast > up) {
      this.walk.way = along < 0 ? 1 : -1
      this.walk.pace = {
        seconds: clamp(0.55 / (0.8 + 0.35 * fast), 0.11, 0.32),
        stride: 0.36,
        lift: 0.08,
      }
      this.walk.want = Math.round(2 + 0.9 * fast)
      this.tip.v += clamp(-along, -5, 5)
      this.sag.v += 0.8
    } else if (up > 0.8) {
      this.height.v = 1 + 0.75 * up
      this.top = up > 4 ? 0.3 : 0
      this.rising = Math.min(3, 0.3 * up)
      this.air = 1e-4
      this.after(0.15, () => this.bounce(0.6 + (6 * up) / (up + 9)))
    } else {
      this.height.v += Math.max(-7, 0.8 * up)
      this.sag.v += 1
    }
    this.hot(1 + Math.min(4, speed / 900))
    this.stage.blaze = Math.max(this.stage.blaze, Math.min(1.6, 0.3 + speed / 2600))
    this.stage.feel()
  }

  /**
   * Two steps. Down, together. Up. `onTop` runs with the sofa over their heads, and with a new
   * seat (`longer`) there is then more of it.
   */
  play(longer = true, onTop?: () => void) {
    if (this.script.length || this.out) return
    this.walk.way = 1
    this.walk.pace = { seconds: 0.27, stride: 0.3, lift: 0.07 }
    this.walk.want = 3
    this.after(1.05, () => {
      this.press = 0.35
    })
    this.after(2.45, () => {
      this.press = -1
      this.charge = 0
      this.heat = 5
      this.heave(0.72)
    })
    this.after(2.86, () => {
      if (longer && this.weeks < MOST_SEATS) {
        this.weeks++
        this.rising = 1.7
        this.air = Math.max(this.air, 1e-4)
        this.drop(this.weeks - 1)
        this.stage.blaze = 1.5
      }
      onTop?.()
    })
  }

  /** Still on the way: a step, the sofa or a cushion in the air. After it things only swing out. */
  get going() {
    const { height, walk, air, top, seats, script, press } = this
    const settled = this.out || (Math.abs(height.x - CARRIED) < 0.03 && Math.abs(height.v) < 0.15)
    return (
      press >= 0 ||
      script.length > 0 ||
      walk.moving ||
      air > 0 ||
      top > 0 ||
      !settled ||
      (!this.out && this.sitting.x > 0.02) ||
      seats.some(({ up }) => up > 0)
    )
  }

  protected moving() {
    return (
      this.walk.moving ||
      this.air > 0 ||
      this.top > 0 ||
      this.seats.some(({ up, here }) => up > 0 || (here > 0 && here < 1)) ||
      [this.height, this.sag, this.length, this.tip, this.pull, this.sitting].some(
        ({ v }) => Math.abs(v) > 0.03
      )
    )
  }

  protected source(): Vec3 {
    return this.out ? [0, 0, 0] : add(this.last.joints.spine_02, [0, 0.1, -0.02])
  }

  camera(): Camera {
    const { room } = this.stage
    const tall = room.height / room.width
    const long = sat((this.length.x - 1) / 9)
    const yaw = lerp(-46, -33, long)
    const across = Math.sin((-yaw * Math.PI) / 180)
    const wide = 2 * (this.half + 2 * ARM + 0.45) * across + 1
    const high = smooth(1, 1.9, this.height.x) + 0.5 * this.air
    // A flat room is widened for the sofa over their heads, from the moment it is thrown
    const peak = (from: number, speed: number) => from + Math.max(0, speed) ** 2 / 19.62
    const top =
      Math.min(HIGHEST, peak(this.height.x, this.height.v)) +
      peak(this.air, this.rising) +
      BACK_HEIGHT
    const width = Math.max(
      Math.max(2.35, wide, 2.55 / tall) + 0.25 * high,
      (top + UNDER_FLOOR) / tall
    )
    return {
      yaw,
      pitch: lerp(6, 11, long),
      at: [
        0,
        this.walk.middle - 0.13 * this.speed,
        Math.max(
          Math.min((width * tall) / 2 - UNDER_FLOOR, 1.16 + 0.14 * high),
          top - (width * tall) / 2
        ),
      ],
      side: 0,
      width,
    }
  }

  fires(): Fire[] {
    const fire = this.trail({
      length: [0.8, 1.3],
      width: [32, 58],
      reach: [58, 120],
      rise: 0.1,
      stand: 0.95,
    })
    const { path } = fire
    // Always out behind them, whichever way they go
    for (let k = path.length - 2; k >= 0; k--)
      path[k][1] = Math.max(path[k][1], path[k + 1][1] + 0.012)
    const mirror = 2 * this.walk.middle
    return [fire, { ...fire, path: path.map(([x, y, z]): Vec3 => [x, mirror - y, z]) }]
  }

  override ash(): Vec3[] {
    const y = this.walk.middle + this.half + 0.2
    return Array.from({ length: 30 }, (_, i): Vec3 => [-0.45, y + 0.95 - (0.75 * i) / 29, 0.1])
  }

  /** On the floor behind each of them, at the heel that is furthest out: nothing hides it there. */
  override strikes() {
    return [this.last, this.partner()].map(({ joints: { foot_l: l, foot_r: r } }, who) => {
      const way = who ? -1 : 1
      const [x, y] = (l[1] - r[1]) * way > 0 ? l : r
      return { at: [x, y + 0.08 * way, 0.02] as Vec3, way: [0, way, 0.6] as Vec3 }
    })
  }

  glow() {
    return { amount: sat(1.2 * this.charge), muscles: ['front_delts', 'side_delts'] }
  }

  place() {
    const { stage } = this
    const middle = this.walk.middle
    /** A place on the sofa, `lift` over its bottom, rolled by `roll`. */
    const on = (y: number, lift = 0, roll = 0): Frame => {
      const way = unit(sub(this.line(y + 0.05), this.line(y - 0.05)))
      const up: Vec3 = [0, -way[2], way[1]]
      const c = Math.cos(roll)
      const s = Math.sin(roll)
      return {
        x: [1, 0, 0],
        y: add(mul(way, c), mul(up, s)),
        z: add(mul(up, c), mul(way, -s)),
        o: add([0, middle, 0], add(this.line(y), mul(up, lift))),
      }
    }
    const { count } = this
    const stretch = this.length.x / count
    this.seats.forEach(({ here, up, turn }, k) => {
      if (here <= 0.02) {
        stage.place(k, null)
        stage.place(FIRST_CUSHION + k, null)
        return
      }
      const y = (this.slot(k) - (count - 1) / 2) * SEAT * stretch
      const cushion = CUSHION_TOP - CUSHION_HALF + Math.max(0, up)
      stage.place(k, on(y), [1, (k < count ? stretch : 1) * here, here])
      stage.place(FIRST_CUSHION + k, on(y, cushion, turn), [1, stretch * here, 1])
    })
    const end = this.half + ARM
    stage.place(FAR_ARM, on(end))
    stage.place(NEAR_ARM, on(-end))
  }

  /** Seats fill from the ends in, so a new one always turns up in the middle. */
  private slot(k: number) {
    if (k >= this.count) return this.count - 1
    return k % 2 ? this.count - 1 - (k - 1) / 2 : k / 2
  }
}
