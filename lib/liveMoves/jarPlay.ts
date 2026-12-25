/** The Jar as a finish: an ordinary day in General Fitness. */
import type { Athlete } from '../exerciseFigure/athlete'
import {
  EasedRoom,
  type FinishEvents,
  type FinishFigure,
  type FinishPlay,
  type FinishRoom,
  type Layer,
} from '../finish/play'
import { sportTheme, type Scheme } from '../sportTokens'
import { streakColors } from '../streakPicture/ink'
import { JAR_BONES, Jar } from './jar'
import { Stage, type StageView } from './stage'
import { ActTouch } from './touch'

/** The jar they start on. The next one is a size bigger. */
const FIRST_JAR = 3
/** Seconds they stand there before they try. */
const WAIT = 0.25
/** How long after it opens Reduce Motion's picture is: the lid is in their hand. */
const STILL_AFTER = 0.6
/** The room is never wider than this share of its height, so there is a whole athlete in it. */
const WIDEST = 1 / 1.3
/** Nor is it taller than this many times its width: what is left is mostly above them. */
const TALLEST = 1.43
const ROOM_ABOVE = 0.6

/** The figure's canvas: the whole picture on a phone, the middle of it in a wide window. */
export function figureCanvas({ width, height }: { width: number; height: number }) {
  const wide = Math.min(width, height)
  return { x: (width - wide) / 2, width: wide }
}

export function jarView({ width, height, wordsHeight }: FinishRoom): StageView {
  const wide = Math.min(width, height * WIDEST)
  const tall = Math.min(height, wide * TALLEST)
  const canvas = { width, height: height + wordsHeight }
  return {
    ...canvas,
    room: {
      x: (width - wide) / 2,
      y: (height - tall) * ROOM_ABOVE,
      width: wide,
      height: tall,
    },
    figure: figureCanvas(canvas),
  }
}

/**
 * - `waiting`: they stand with the jar.
 * - `trying`: it is stuck.
 * - `open`: it gave. From here a finger plays with it.
 */
type JarStep = 'waiting' | 'trying' | 'open'

export class JarPlay implements FinishPlay {
  readonly dust = null
  readonly scale = 1
  private readonly act = new Jar(FIRST_JAR)
  private readonly stage: Stage
  private readonly touch = new ActTouch(this.act)
  private readonly room: EasedRoom
  private step: JarStep = 'waiting'
  /** The athlete can be drawn. Until then there is no picture, and it doesn't start. */
  private shown = false
  /** Seconds into the step. */
  private time = 0
  private quiet = false
  /** A finger has played with it. */
  private played = false

  constructor(room: FinishRoom, athlete: Athlete, events: FinishEvents) {
    this.room = new EasedRoom(room)
    this.stage = new Stage(this.act, JAR_BONES, athlete, jarView(room), (strong) => {
      if (strong) this.opened(events)
      // On its own only the moment it opens is felt
      else if (this.played) events.onTouch?.()
    })
  }

  private opened(events: FinishEvents) {
    this.step = 'open'
    if (this.quiet) return
    events.onHit?.()
    events.onReady?.()
  }

  readonly figure: FinishFigure = {
    canvas: figureCanvas,
    createRenderer: (device, options) => this.stage.createRenderer(device, options),
    packed: () => this.stage.packed,
    shown: () => {
      this.shown = true
    },
  }

  get waiting() {
    return this.step === 'waiting'
  }

  advance(dt: number): boolean {
    if (this.room.moving) {
      this.room.step(dt)
      this.stage.resize(jarView(this.room.now))
    }
    if (!this.shown) return true
    this.time += dt
    if (this.step === 'waiting') {
      if (this.time < WAIT) return true
      this.step = 'trying'
      this.act.play()
    }
    this.touch.advance(dt)
    return this.stage.advance(dt) || this.room.moving
  }

  putOff(): boolean {
    if (this.step === 'open') return false
    if (this.step === 'trying') {
      this.step = 'waiting'
      this.act.reset(FIRST_JAR)
      this.stage.settle(0)
    }
    this.time = 0
    return true
  }

  finish() {
    this.quiet = true
    this.room.settle()
    this.stage.resize(jarView(this.room.now))
    this.act.reset(FIRST_JAR)
    this.act.open()
    this.stage.settle(STILL_AFTER)
    this.quiet = false
  }

  resize(room: FinishRoom) {
    this.room.resize(room)
    this.stage.resize(jarView(this.room.now))
  }

  down(id: number, x: number, y: number, at: number) {
    if (this.waiting) return
    this.played = true
    this.touch.down(id, x, y, at)
    this.stage.wake()
  }
  move(id: number, x: number, y: number, at: number) {
    this.touch.move(id, x, y, at)
  }
  up(id: number) {
    this.touch.up(id)
  }
  cancel() {
    // Nobody let go of it, so nothing is felt
    this.played = false
    this.touch.cancel()
  }

  layers(): Layer[] {
    // The fire is never there without them
    if (!this.shown) return []
    return [{ name: 'fire', draw: (pen, { scheme }) => this.stage.draw(pen, COLORS[scheme]) }]
  }
}

const COLORS = Object.fromEntries(
  (['chalkboard', 'whiteboard'] as const).map((scheme) => [
    scheme,
    streakColors(scheme, sportTheme('general-fitness', scheme).instrumentBackground.hex),
  ])
) as Record<Scheme, ReturnType<typeof streakColors>>
