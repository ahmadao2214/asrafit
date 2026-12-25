import type { Scheme } from '../sportTokens'
import { lineColors } from './colors'
import type { MakeToy } from './scenes'
import { Stage, type Drawing } from './stage'
import type { Toy, ToyHost } from './toy'

/** The longest step a scene takes at once. A slower frame is several, so it still keeps time. */
const LONGEST_STEP = 1 / 30
/** The most one frame moves it on: after a stall the scene carries on, it doesn't jump. */
const LONGEST_FRAME = 0.1
/**
 * With nothing moving for this long the scene is at rest, and drawing stops until a touch. It is
 * longer than any scene waits before it puts itself back.
 */
const REST_AFTER_MS = 12_000

export interface ToyEvents {
  /** The joke has landed. Once, until the scene has put itself back. */
  onPayoff: () => void
  /** The scene has put itself back. */
  onRest: () => void
}

const unmoved = (a: Drawing[], b: Drawing[]) =>
  a.length === b.length &&
  a.every(
    (drawing, i) =>
      drawing.mesh === b[i].mesh &&
      drawing.version === b[i].version &&
      drawing.alpha === b[i].alpha &&
      drawing.move.every((value, k) => Math.abs(value - b[i].move[k]) < 1e-5)
  )

/** One sport's scene being played: its clock, the finger on it, and what it draws. */
export class ToyPlay {
  readonly stage: Stage
  private readonly toy: Toy
  private clock = 0
  private due: { at: number; run: () => void }[] = []
  private finger: number | null = null
  private stillFor = 0
  private landed = false

  constructor(
    make: MakeToy,
    size: { width: number; height: number },
    scheme: Scheme,
    calm: boolean,
    events: ToyEvents
  ) {
    this.stage = new Stage(size.width, size.height, lineColors(scheme))
    const host: ToyHost = {
      calm,
      now: () => this.clock,
      after: (milliseconds, run) => this.due.push({ at: this.clock + milliseconds, run }),
      payoff: () => {
        if (this.landed) return
        this.landed = true
        events.onPayoff()
      },
      rest: () => {
        this.landed = false
        events.onRest()
      },
    }
    this.toy = make(this.stage, host)
    this.advance(0)
  }

  /** The room changed: the same scene goes on in it, larger or smaller. */
  resize(width: number, height: number) {
    this.stage.width = width
    this.stage.height = height
  }
  get drawings(): readonly Drawing[] {
    return this.stage.drawings
  }
  /** A finger is on it. */
  get held() {
    return this.finger !== null
  }
  /** Nothing has moved for a while, and nothing will until a touch. */
  get still() {
    return this.finger === null && this.stillFor > REST_AFTER_MS
  }

  /** Moves the scene on and draws it to the list. */
  advance(seconds: number) {
    const dt = Math.min(LONGEST_FRAME, Math.max(0, seconds))
    const before = this.stage.drawings
    this.stage.begin(this.toy.camera)
    const steps = Math.ceil(dt / LONGEST_STEP) || 1
    for (let i = 0; i < steps; i++) this.step(dt / steps)
    this.toy.draw(this.clock)
    const same = this.due.length === 0 && unmoved(this.stage.drawings, before)
    this.stillFor = same ? this.stillFor + dt * 1000 : 0
  }

  private step(dt: number) {
    this.clock += dt * 1000
    const ready = this.due.filter(({ at }) => at <= this.clock)
    this.due = this.due.filter(({ at }) => at > this.clock)
    for (const { run } of ready) run()
    this.toy.step(dt || 0.001, this.clock)
  }

  /** One finger plays; a second one is ignored until it lifts. */
  down(id: number, x: number, y: number) {
    if (this.finger !== null) return
    this.finger = id
    this.stillFor = 0
    this.toy.down(x, y)
  }
  move(id: number, x: number, y: number) {
    if (id === this.finger) this.toy.move(x, y)
  }
  up(id: number) {
    if (id !== this.finger) return
    this.finger = null
    this.toy.up()
  }
  /** The system took the finger away. */
  cancel() {
    if (this.finger !== null) this.up(this.finger)
  }
}
