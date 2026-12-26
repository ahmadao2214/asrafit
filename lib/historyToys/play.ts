import type { Scheme } from '../sportTokens'
import { Hearing } from '../toySound/hearing'
import type { Voice } from '../toySound/sounds'
import { lineColors } from './colors'
import type { MakeToy } from './scenes'
import { ease } from './space'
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
/** This long after the last touch the scene is still being played: a joke lands and is put back. */
const PLAYED_MS = 12_000
/**
 * Without a touch for this long, what moves by itself slows to a stop. The scene is then at rest
 * about a minute after the touch.
 */
const IDLE_MS = 45_000
/** How long that takes, and how long it takes to start again. */
const SLOWING_MS = 3000
const WAKING_MS = 800

/** `playing`: a finger is on it, or was just now. `still`: nothing will move until a touch. */
export type ToyPace = 'playing' | 'waiting' | 'still'

export interface ToyEvents {
  /** The joke has landed. Once, until the scene has put itself back. */
  onPayoff: () => void
  /** The scene has put itself back. */
  onRest: () => void
  /** Something a finger set going hit something, and this is what it sounds like. */
  onSound?: (voices: Voice[]) => void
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
  /** Never 0, which a scene keeps for “hasn’t happened”: a tap can come before the first frame. */
  private clock = 1
  private due: { at: number; run: () => void }[] = []
  private finger: number | null = null
  private stillFor = 0
  /** Since a finger was on it, or since it opened. */
  private untouchedFor = 0
  private touched = false
  private idleClock = 0
  /** From 0, stopped, to 1. */
  private idling: number
  private landed = false
  private readonly hearing = new Hearing()

  constructor(
    make: MakeToy,
    size: { width: number; height: number },
    scheme: Scheme,
    private readonly calm: boolean,
    events: ToyEvents
  ) {
    this.stage = new Stage(size.width, size.height, lineColors(scheme))
    this.idling = calm ? 0 : 1
    const host: ToyHost = {
      calm,
      now: () => this.clock,
      idle: () => this.idleClock,
      idlePace: () => ease(this.idling),
      after: (milliseconds, run) => this.due.push({ at: this.clock + milliseconds, run }),
      hit: (sound, speed, size = 1) => {
        const voices = this.hearing.hit(sound, speed, size, this.clock)
        if (voices) events.onSound?.(voices)
      },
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
  get pace(): ToyPace {
    if (this.still) return 'still'
    return this.touched && this.untouchedFor < PLAYED_MS ? 'playing' : 'waiting'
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
    this.untouchedFor = this.held ? 0 : this.untouchedFor + dt * 1000
    if (!this.calm) {
      const change = this.untouchedFor > IDLE_MS ? -dt / SLOWING_MS : dt / WAKING_MS
      this.idling = Math.min(1, Math.max(0, this.idling + change * 1000))
    }
    this.idleClock += dt * 1000 * ease(this.idling)
    const ready = this.due.filter(({ at }) => at <= this.clock)
    this.due = this.due.filter(({ at }) => at > this.clock)
    for (const { run } of ready) run()
    this.toy.step(dt || 0.001, this.clock)
  }

  /** One finger plays; a second one is ignored until it lifts. */
  down(id: number, x: number, y: number) {
    if (this.finger !== null) return
    this.finger = id
    this.touched = true
    this.wake()
    this.hearing.touch(this.clock)
    this.toy.down(x, y)
  }
  move(id: number, x: number, y: number) {
    if (id === this.finger) this.toy.move(x, y)
  }
  up(id: number) {
    if (id !== this.finger) return
    this.finger = null
    this.wake()
    this.hearing.lift(this.clock)
    this.toy.up()
  }
  /** Drawing goes on, whatever the scene does with the touch. */
  private wake() {
    this.stillFor = this.untouchedFor = 0
  }
  /**
   * The system took the finger away. The scene lets go of what it had, which can count as a tap,
   * but nobody meant it, so it isn't heard.
   */
  cancel() {
    if (this.finger === null) return
    this.hush()
    this.finger = null
    this.wake()
    this.toy.up()
  }
  /** It is out of sight: nothing is heard until the next touch. */
  hush() {
    this.hearing.hush()
  }
}
