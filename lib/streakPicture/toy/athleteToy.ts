/**
 * The athlete, once they are still. Hold them and they wind up while the fire grows; let go and
 * all of it comes out at once. What each kind of move does with that is in the three files beside
 * this one; here is what they share: the charge, the heat, the blow and what flies off it.
 */
import { TAU, clamp, lerp, rgba, smooth, type InkColor, type Pen, type Point } from '../../boardInk'
import { seeded } from '../../finish/shapes'
import type { Sound } from '../../toySound'
import type { PlayedPicture } from '../athlete'
import type { PictureBox } from '../fire'
import { Flint } from '../flint'
import { drawFlame, drawSparks, strokeInk, type StreakColors } from '../ink'
import type { StreakLook } from '../look'
import { REST, SETTLE, type Moment } from '../play'
import { HEAT, drawBursts, drawRays, hotColors, leap, older, type Burst } from './effects'
import { NO_NUDGE, STEP, Shake, TAP_POINTS, TAP_SECONDS } from './toy'
import type { HitHeard } from './sounds'
import type { Body, Nudge, Reach, Room, Toy } from './toy'

/** Seconds to wind up all the way. */
const FULL = 3.2
/** Each of these is felt on the way up. */
const BEATS = [0.34, 0.67, 1]
const GRAVITY = 620
/** Seconds the number takes to come down again. */
const HOP = 0.46

/** A spark, or a drop of water: that one ends where it came from. */
interface Bit {
  x: number
  y: number
  vx: number
  vy: number
  age: number
  life: number
  size: number
  color: InkColor
  floor: number
  wet: boolean
}

export interface AthleteSetting {
  picture: PlayedPicture
  look: StreakLook
  box: PictureBox
  colors: StreakColors
  /** Something hit something. */
  felt: (strong: boolean) => void
  /** And can be heard. `sound` and `size` are their own, for whatever they land on or push off. */
  hit: HitHeard
  sound: Sound
  size: number
}

interface Finger {
  x: number
  y: number
  /** Where it came down. */
  from: Point
  since: number
  moved: number
}

export abstract class AthleteToy implements Toy {
  readonly behind = true
  private readonly place: Reach
  flipped = false

  protected finger: Finger | null = null
  /** How far they are wound up, 0 to 1. */
  protected charge = 0
  /** What the last one was let go with, 0 to 1. */
  protected force = 0
  protected heat = 0
  /** How strongly the fire flares from the last blow. */
  protected flare = 0
  /** Points they are pulled out of place. */
  protected pull: [number, number] = [0, 0]
  /** 1 is squashed flat; it springs back. */
  protected squash = 0
  protected squashing = 0
  /** Everything holds still for a beat when it lands. */
  private stop = 0

  /** Seconds since somebody took hold, less the beats it held still. */
  protected time = 0
  /** The fire's clock. */
  protected t = REST
  /** Seconds since they last came to rest. */
  protected rested = 0
  private readonly flint = new Flint()
  private playing = false
  private room: Room
  private aura = 0
  private beat = 0
  /** The flame jumps at each beat. */
  private pulse = 0
  private rays = 0
  private bursts: Burst[] = []
  private bits: Bit[] = []
  private readonly quake = new Shake()
  private hop = { force: 0, age: HOP }

  constructor(
    protected readonly setting: AthleteSetting,
    /** What is on screen before anybody touches it. */
    resting: Moment
  ) {
    const { box, picture } = setting
    this.room = { top: 0, bottom: box.height, number: null }
    const circles = picture.covers(resting)
    const left = Math.max(0, Math.min(...circles.map(([x, , r]) => x - r)))
    const right = Math.min(box.width, Math.max(...circles.map(([x, , r]) => x + r)))
    const top = Math.max(0, Math.min(...circles.map(([, y, r]) => y - r)))
    const bottom = Math.min(box.height, Math.max(...circles.map(([, y, r]) => y + r)))
    this.place = {
      x: (left + right) / 2,
      y: (top + bottom) / 2,
      halfWidth: (right - left) / 2,
      halfHeight: (bottom - top) / 2,
    }
  }

  // ── What each kind of move says ───────────────────────────────────────────

  /** The move at this instant; the fire's clock and its strength are added here. */
  protected abstract get act(): Moment
  /** Whether they stand still in their place, with nothing left to do. */
  protected abstract get idle(): boolean
  protected abstract grab(): void
  protected abstract release(tap: boolean): void
  /** The finger was taken away. */
  protected abstract drop(): void
  protected abstract step(dt: number): void
  /** How much more the fire flares, at most. */
  protected abstract readonly flares: number
  /** Where the blow lands. */
  protected abstract blows(): Point[]
  /** The middle of them, for the chalk drawn in while they wind up. */
  protected abstract get middle(): Point

  /** Points the whole scene is moved down, to keep a high jump in view. */
  protected get sink(): number {
    return 0
  }
  /** Points they are from where the picture has them, and radians they are turned. */
  protected get flight(): { x: number; y: number; turn: number } {
    return { x: 0, y: 0, turn: 0 }
  }
  protected splashes = false
  protected drawMore(_pen: Pen, _colors: StreakColors): void {}

  // ── What they all do ──────────────────────────────────────────────────────

  protected get burns(): boolean {
    const { fire } = this.setting.look
    return fire === 'burning' || fire === 'low'
  }

  get reach(): Reach {
    return { ...this.place, x: this.inside(this.place.x) }
  }

  get on(): boolean {
    return this.playing
  }

  get held(): boolean {
    return this.finger !== null
  }

  get shake(): Point {
    return this.quake.at
  }

  get nudge(): Nudge {
    const { force, age } = this.hop
    if (age < HOP) {
      const share = age / HOP
      if (share < 0.3) {
        const up = leap(share / 0.3)
        return { x: 0, y: -34 * force * up, turn: -5 * force * up }
      }
      const down = clamp((share - 0.3) / 0.42)
      const back = smooth((share - 0.72) / 0.28)
      return {
        x: 0,
        y: lerp(-34, 3, down * down) * force * (1 - back),
        turn: -5 * force * (1 - down),
      }
    }
    // It trembles while the fire is about to come out
    const much = this.charge > 0 ? this.aura - 0.5 : 0
    if (much <= 0) return NO_NUDGE
    return {
      x: Math.sin(this.time * 83) * much * 3.4,
      y: Math.cos(this.time * 97) * much * 2.4,
      turn: 0,
    }
  }

  /** The move, without the fire's own clock and strength. */
  private get now(): Moment {
    return { ...this.act, t: this.t, clock: this.time, playing: true }
  }

  get moment(): Moment {
    const act = this.now
    const flare = 1 + this.flares * (1 - Math.exp(-0.55 * this.flare))
    const power = act.power * (flare + 0.45 * clamp(this.heat / HEAT))
    return { ...act, power, struck: this.flint.age }
  }

  get body(): Body {
    const { picture, box } = this.setting
    const { x, y, turn } = this.flight
    const act = this.now
    const tall = 1 - this.squash - (this.charge > 0 ? 0.07 * this.aura : 0)
    const wide = 1 / Math.sqrt(tall)
    const [px, py] = picture.body(act, 'pelvis')
    const [qx, qy] = picture.under(act)
    const [mx, my] = [box.width / 2, box.height / 2]
    // Turned about the hips, squashed against the ground, and moved: all of it about the middle
    // of the view, which is what a transform turns and scales about
    const cos = Math.cos(turn)
    const sin = Math.sin(turn)
    const across = (mx - px) * cos + (my - py) * sin + px - qx
    const down = -(mx - px) * sin + (my - py) * cos + py - qy
    const dx = across * wide + qx - mx + x + this.pull[0] + this.tremble
    const dy = down * tall + qy - my + y + this.pull[1] + this.sink
    const way = this.flipped ? -1 : 1
    return { x: dx * way, y: dy, scaleX: wide * way, scaleY: tall, turn: -turn }
  }

  private get tremble(): number {
    return this.charge > 0 ? Math.sin(this.time * 71) * (0.6 + 3.2 * this.charge) : 0
  }

  enter(room: Room): void {
    this.room = room
  }

  private inside(x: number): number {
    return this.flipped ? this.setting.box.width - x : x
  }

  down(x: number, y: number, at: number): void {
    if (!this.playing) {
      this.playing = true
      this.t = REST - SETTLE
    }
    const px = this.inside(x)
    this.finger = { x: px, y, from: [px, y], since: at, moved: 0 }
    this.rested = 0
    this.flint.touch()
    this.grab()
  }

  move(x: number, y: number): void {
    const { finger } = this
    if (!finger) return
    finger.x = this.inside(x)
    finger.y = y
    const [fromX, fromY] = finger.from
    finger.moved = Math.max(finger.moved, Math.hypot(finger.x - fromX, y - fromY))
  }

  up(at: number): void {
    const { finger } = this
    if (!finger) return
    this.finger = null
    this.release(finger.moved < TAP_POINTS && at - finger.since < TAP_SECONDS)
    this.charge = 0
    this.beat = 0
  }

  cancel(): void {
    if (!this.finger) return
    this.finger = null
    this.charge = 0
    this.beat = 0
    this.drop()
  }

  protected warm(by: number): void {
    this.heat = Math.min(HEAT + 2.5, this.heat + by)
  }

  protected windUp(dt: number): void {
    this.charge = Math.min(1, this.charge + dt / FULL)
  }

  /** It lands. The bigger the wind-up, the longer everything holds still first. */
  protected land(strength: number, hold: number): void {
    this.flare = 0.35 + strength
    this.squashing = 1.3 + 1.1 * Math.min(3, strength)
    this.stop = hold
    this.settle()
    this.setting.felt(this.force > 0.3)
    this.sounds(1.6 + 0.8 * strength)
  }

  /** What they do is heard, at so many metres a second. */
  protected sounds(speed: number): void {
    const { hit, sound, size } = this.setting
    hit(sound, speed, size)
  }

  /** Their move is over. One that leads straight into the next, or into a hold, strikes nothing. */
  protected finish(more: boolean): void {
    this.flint.end({ more: more || this.finger !== null, big: this.force >= 0.3 })
  }

  /** They came to rest: the fire dies down from here. */
  protected settle(): void {
    this.rested = 0
    this.t = REST - SETTLE
  }

  advance(seconds: number): void {
    const steps = Math.max(1, Math.ceil(seconds / STEP))
    for (let i = 0; i < steps && this.playing; i++) this.tick(seconds / steps)
  }

  private tick(dt: number): void {
    if (dt <= 0) return
    if (this.stop > 0) {
      this.stop -= dt
      if (this.stop <= 0) this.blow()
      return
    }
    this.time += dt
    this.flint.advance(dt)
    const { charge } = this
    const cooling = (this.heat >= HEAT ? 0.75 : 0.5) * (this.rested > 1 ? 3 : 1)
    this.heat = Math.max(0, this.heat - dt * cooling)
    this.flare *= Math.exp((-dt * 3.4) / (1 + 2.2 * this.force))
    this.aura = lerp(this.aura, charge, 1 - Math.exp(-dt * (charge > this.aura ? 14 : 11)))
    this.pulse = Math.max(0, this.pulse - dt * 3)
    this.rays = Math.max(0, this.rays - dt * 2.7)
    this.quake.advance(dt)
    this.hop.age += dt
    this.bursts = older(this.bursts, dt)
    this.fall(dt)
    this.squashing += (-700 * this.squash - 17 * this.squashing) * dt
    this.squash += this.squashing * dt
    this.step(dt)
    this.count()

    if (this.finger || !this.idle) {
      this.rested = 0
      this.t += dt
      return
    }
    this.rested += dt
    const left = 1 - clamp(this.rested / SETTLE)
    this.t = Math.max(this.t, REST - SETTLE * left * left)
    const quiet =
      !left && this.heat < 0.05 && this.flare < 0.01 && !this.bits.length && !this.bursts.length
    if (quiet && Math.hypot(...this.pull) < 0.3) this.rest()
  }

  private count(): void {
    const beat = BEATS.filter((at) => this.charge >= at).length
    if (beat > this.beat) {
      this.pulse = 1
      this.setting.felt(beat === BEATS.length)
      if (beat === BEATS.length) this.rays = 1
    }
    this.beat = beat
  }

  /** Exactly as it was before anybody touched it. */
  private rest(): void {
    this.playing = false
    this.flint.clear()
    this.t = REST
    this.heat = this.flare = this.aura = this.rays = this.pulse = 0
    this.squash = this.squashing = this.force = 0
    this.pull = [0, 0]
  }

  private fall(dt: number): void {
    for (const bit of this.bits) {
      bit.age += dt
      bit.x += bit.vx * dt
      bit.y += bit.vy * dt
      bit.vy += GRAVITY * dt
      bit.vx *= Math.exp(-dt * 0.9)
      if (bit.y <= bit.floor || bit.vy <= 0) continue
      if (bit.wet) bit.age = bit.life
      else {
        bit.y = bit.floor
        bit.vy *= -0.42
        bit.vx *= 0.7
      }
    }
    this.bits = this.bits.filter(({ age, life }) => age < life)
  }

  /** On the screen, wherever they face. */
  private seen([x, y]: Point): Point {
    return [this.inside(x), y + this.sink]
  }

  /** The payoff. All of it is in step with how long they were wound up. */
  private blow(): void {
    const { force, burns, splashes, room } = this
    const { box, colors } = this.setting
    const { width } = box
    const at = this.blows().map((point) => this.seen(point))
    const pair = at.length > 1
    if (force < 0.05) return
    at.forEach(([x, y], n) => {
      const seed = n * 50 + Math.round(this.time * 10)
      const size = 46 + width * 1.05 * force
      this.bursts.push({
        x,
        y,
        radius: (pair ? 0.8 : 1) * size,
        age: 0,
        life: 0.36 + 0.62 * force,
        seed,
      })
      if (force > 0.6 && burns) {
        const radius = width * 1.5 * force
        this.bursts.push({
          x,
          y,
          radius,
          age: -0.16,
          life: 0.5 + 0.5 * force,
          seed: seed + 7,
          ring: true,
        })
      }
      const random = seeded(Math.round(this.time * 100) + n)
      const count = Math.round((pair ? 0.6 : 1) * 110 * force * force + 10 * force)
      for (let i = 0; i < count; i++) {
        const angle = random() * TAU
        const fast = (120 + 620 * random()) * (0.35 + 0.75 * force)
        this.bits.push({
          x,
          y,
          vx: Math.cos(angle) * fast,
          vy: Math.sin(angle) * fast - 190 * force,
          age: 0,
          life: 0.7 + 1.5 * random() * (0.4 + force),
          size: 1.4 + 3.2 * random() * (0.5 + force * 0.6),
          color: burns ? hotColors(colors, this.heat).fire[i % 3] : colors.words,
          floor: splashes ? y + 3 : room.bottom - 3,
          wet: splashes,
        })
      }
      const drops = splashes ? Math.round(12 + 60 * force) : 0
      for (let i = 0; i < drops; i++) {
        const angle = -Math.PI / 2 + (random() - 0.5) * 1.9
        const fast = (150 + 330 * random()) * (0.8 + 0.7 * force)
        this.bits.push({
          x: x + (random() - 0.5) * 16,
          y: y - 2,
          vx: Math.cos(angle) * fast,
          vy: Math.sin(angle) * fast,
          age: 0,
          life: 1.6,
          size: 1.2 + 2.2 * random(),
          color: colors.words,
          floor: y + 3,
          wet: true,
        })
      }
    })
    this.quake.start(2 + 13 * force)
    if (force > 0.25) this.hop = { force, age: 0 }
  }

  /** The floor and the fire are drawn with the rest, behind the athlete and the words. */
  back(): void {}

  over(pen: Pen): void {
    if (!this.playing) return
    const { picture, box, colors: usual } = this.setting
    const { charge, burns, t } = this
    const heat = this.heat + 7.4 * charge
    const colors = burns ? hotColors(usual, heat) : usual
    const { moment } = this
    pen.save()
    if (this.flipped) {
      pen.translate(box.width, 0)
      pen.scale(-1, 1)
    }
    pen.translate(0, this.sink)
    this.drawAura(pen, colors)
    pen.restore()
    pen.save()
    if (this.splashes) {
      // Nothing burns under the water
      const [, surface] = picture.under(moment)
      pen.beginPath()
      pen.moveTo(-900, -1200)
      pen.lineTo(box.width + 900, -1200)
      pen.lineTo(box.width + 900, surface + 4)
      pen.lineTo(-900, surface + 4)
      pen.closePath()
      pen.clip()
    }
    drawBursts(pen, this.bursts, t, colors, burns)
    pen.restore()
    this.drawBits(pen)
    pen.save()
    if (this.flipped) {
      pen.translate(box.width, 0)
      pen.scale(-1, 1)
    }
    pen.translate(0, this.sink)
    picture.back(pen, moment, colors)
    // Wound up, the fire gathers at the end of the limb and waits
    if (charge > 0.02 && burns) {
      for (const [x, y] of picture.leads(moment)) {
        drawFlame(
          pen,
          [x + this.tremble, y + 6],
          lerp(15, 42, charge) * (this.splashes ? 1.5 : 1),
          lerp(38, 160, leap(charge)),
          t,
          colors,
          { seed: 11, round: 0 }
        )
        drawSparks(pen, { x, y, width: 40, height: 110 }, Math.round(20 * charge), t, colors)
      }
    }
    this.drawMore(pen, colors)
    if (this.rays > 0) drawRays(pen, this.middle, this.rays, colors, 64)
    pen.restore()
  }

  /** The fire behind them while they wind up, and chalk drawn in like a breath. */
  private drawAura(pen: Pen, colors: StreakColors): void {
    const { aura, pulse, t, time, room, middle, burns } = this
    if (aura < 0.02) return
    const { width } = this.setting.box
    const [x, y] = this.setting.picture.under(this.now)
    if (burns) {
      const tall = y - room.top
      const height = Math.min(tall + 30, lerp(36, tall * 1.12, aura ** 1.15)) * (1 + 0.14 * pulse)
      const wide = lerp(24, width * 0.4, aura) * (1 + 0.12 * pulse)
      drawFlame(pen, [x, y], wide, height, t, colors, { seed: 29, round: 0 })
      drawSparks(
        pen,
        { x, y: y - 20, width: wide * 1.15, height },
        Math.round(46 * aura),
        t,
        colors
      )
    }
    for (let i = 0; i < Math.round(6 + 12 * aura); i++) {
      const random = seeded(i * 17 + 3)
      const left = 1 - ((time * (1 + 1.2 * aura) + random()) % 1)
      const angle = random() * TAU
      const far = 30 + left * (70 + 130 * aura)
      const long = far + 10 + 18 * aura * left
      strokeInk(
        pen,
        [
          [middle[0] + Math.cos(angle) * far, middle[1] + Math.sin(angle) * far],
          [middle[0] + Math.cos(angle) * long, middle[1] + Math.sin(angle) * long],
        ],
        2.4,
        i + 3,
        colors.words,
        colors,
        { alpha: 0.75 * aura * (1 - left) * Math.min(1, left * 5), taper: 3 }
      )
    }
  }

  private drawBits(pen: Pen): void {
    for (const { x, y, vx, vy, age, life, size, color } of this.bits) {
      const left = 1 - age / life
      const long = Math.min(9, Math.hypot(vx, vy) * 0.016)
      pen.fillStyle = rgba(color, Math.min(1, left * 2.4))
      pen.beginPath()
      pen.ellipse(
        x,
        y,
        size * left + 0.6 + long * 0.5,
        size * left * 0.62 + 0.5,
        Math.atan2(vy, vx),
        0,
        TAU
      )
      pen.fill()
    }
  }
}
