/** The back tuck: held, they crouch; the longer, the higher they go and the more they turn. */
import { TAU, clamp, lerp, smooth, type Point } from '../../boardInk'
import { MOVE_FPS } from '../moves'
import { STILL, TUCK_END, TUCK_OFF, TUCK_ON, type Moment } from '../play'
import { AthleteToy, type AthleteSetting } from './athleteToy'
import { TAP_SECONDS } from './toy'

/** The lowest they crouch. */
const CROUCH = 12
const LANDED = 41
const LEAST = 0.1
/** From here on they turn round once more, and from there twice. */
const TWICE = 0.34
const THREE_TIMES = 0.8
/** Metres higher than recorded, at most. */
const HIGHER = 0.75
/** How much of that the view goes up with them. */
const FOLLOW = 0.62

type Step = 'standing' | 'crouching' | 'going'

export class TuckToy extends AthleteToy {
  protected readonly flares = 1.4
  private phase: Step = 'standing'
  private frame = 0
  private heldFor = 0
  private next = false
  /** The last jump's force, for the arc it left. */
  private shape = 0
  /** How much of the fire shows: none before they take off. */
  private lit = 1

  constructor(setting: AthleteSetting) {
    super(setting, STILL)
  }

  protected get act(): Moment {
    const { frame, lit, shape } = this
    const out = this.setting.look.fire === 'out'
    return {
      ...STILL,
      frame,
      power: lit,
      lit: out || (lit > 0.02 && (!frame || frame > TUCK_OFF)),
      air: (at) => this.airAt(at, shape),
    }
  }
  protected get idle(): boolean {
    return this.phase === 'standing'
  }
  protected get middle(): Point {
    const { picture } = this.setting
    const [x, y] = picture.under(this.act)
    return [x, y - 0.8 * picture.metre]
  }

  private airAt(frame: number, force: number): { up: number; turn: number } {
    const share = clamp((frame - TUCK_OFF) / (TUCK_ON - TUCK_OFF))
    const turns = force < TWICE ? 0 : force < THREE_TIMES ? 1 : 2
    return {
      up: HIGHER * Math.min(1, force * 1.15) * 4 * share * (1 - share),
      turn: TAU * turns * smooth((share - 0.12) / 0.74),
    }
  }
  private get air() {
    return this.phase === 'going' ? this.airAt(this.frame, this.force) : { up: 0, turn: 0 }
  }
  protected get sink(): number {
    return FOLLOW * this.air.up * this.setting.picture.metre
  }
  protected get flight() {
    const { up, turn } = this.air
    return { x: 0, y: -up * this.setting.picture.metre, turn }
  }

  protected grab(): void {
    if (this.phase === 'going') return
    this.phase = 'crouching'
    this.heldFor = 0
  }

  protected release(): void {
    this.warm(1)
    if (this.phase === 'going') this.next = true
    else this.go(Math.max(LEAST, this.charge))
  }

  protected drop(): void {
    if (this.phase === 'crouching') this.go(LEAST)
  }

  private go(force: number): void {
    this.phase = 'going'
    this.force = this.shape = force
    this.warm(8 * force)
    this.setting.felt(force > 0.5)
    this.setting.hit('air', 1 + 3 * force)
  }

  protected step(dt: number): void {
    const { finger } = this
    const want: [number, number] = [0, 0]
    if (this.phase === 'crouching') {
      this.lit = Math.max(0, this.lit - dt * 6)
      this.heldFor += dt
      this.frame = Math.min(CROUCH, this.frame + dt * MOVE_FPS * 1.25)
      if (this.frame === CROUCH && this.heldFor > TAP_SECONDS) this.windUp(dt)
      if (finger) {
        const [dx, dy] = [finger.x - finger.from[0], finger.y - finger.from[1]]
        const far = Math.hypot(dx, dy) || 1
        const lean = (34 * (1 - Math.exp(-far / 80))) / far
        want[0] = dx * lean
        want[1] = Math.min(0, dy * lean)
      }
    }
    const share = 1 - Math.exp(-dt * (this.phase === 'going' ? 26 : 16))
    this.pull = [lerp(this.pull[0], want[0], share), lerp(this.pull[1], want[1], share)]
    if (this.phase === 'going') this.jump(dt)
    if (this.phase !== 'standing') return
    this.lit = Math.min(1, this.lit + dt * 3.2)
    this.shape *= Math.exp(-dt * 6)
  }

  private jump(dt: number): void {
    const { force, frame } = this
    const share = (frame - TUCK_OFF) / (TUCK_ON - TUCK_OFF)
    // Higher takes longer
    const slow = share > 0 && share < 1 ? Math.sqrt(1 + Math.min(1, force * 1.15)) : 1
    const fast = frame < CROUCH ? 1.5 : 1 + 0.15 * force
    this.frame += (dt * MOVE_FPS * fast) / slow
    if (this.frame < TUCK_OFF) this.lit = 0
    else if (force >= TWICE && this.frame > LANDED + 7) {
      this.lit = Math.max(0, this.lit - dt * 4.5)
    } else this.lit = 1
    if (frame < LANDED && this.frame >= LANDED) {
      this.frame = LANDED
      this.land(0.4 + 3 * force, 0.012 + 0.13 * force)
      this.finish(this.next)
    }
    if (this.frame < TUCK_END) return
    this.frame = 0
    this.phase = 'standing'
    if (force >= TWICE) this.lit = this.shape = 0
    if (this.finger) this.grab()
    if (!this.next) return
    this.next = false
    this.phase = 'crouching'
    this.go(LEAST)
  }

  protected blows(): Point[] {
    return this.setting.picture.leads(this.act)
  }
}
