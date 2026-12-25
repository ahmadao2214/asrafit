/** What the finishes share: how the screen plays, touches and draws any of them. */
import type { Pen } from '../boardInk'
import type { SkinTone } from '../exerciseFigure/skinTone'
import type { CreateFigureRenderer } from '../exerciseFigure/types'
import type { Scheme } from '../sportTokens'
import type { ChalkDust } from './dust'

/** The screen's width, the height above the words, how much they take, and where they start. */
export interface FinishRoom {
  width: number
  height: number
  wordsHeight: number
  wordsLeft: number
}

export interface FinishPaint {
  scheme: Scheme
  tone: SkinTone
}

/** One part of the picture. Parts are drawn back to front. */
export interface Layer {
  name: string
  /**
   * The same key as last time is the same drawing, so a phone keeps it and only
   * moves it. Without one it is drawn afresh.
   */
  key?: string | number
  draw: (pen: Pen, paint: FinishPaint) => void
  /** Where its zero point goes, how it is turned, then stretched. */
  x?: number
  y?: number
  angle?: number
  scaleX?: number
  scaleY?: number
}

export interface FinishEvents {
  /** The moment to feel. */
  onHit?: () => void
  /** A finger did something small. */
  onTouch?: () => void
  /** The words can show now. */
  onReady?: () => void
}

/** The app's own athlete in a finish, on a canvas over the drawing. */
export interface FinishFigure {
  createRenderer: CreateFigureRenderer<Float32Array>
  /** The frame now. The same array every time. */
  packed: () => Float32Array
  /** Where its canvas goes in the picture. It is as tall. */
  canvas: (size: { width: number; height: number }) => { x: number; width: number }
  /** It can be drawn: until then nothing starts. */
  shown: () => void
}

export interface FinishPlay {
  /** The athlete, for a finish that has one. */
  readonly figure?: FinishFigure
  /** Nothing has happened yet. */
  readonly waiting: boolean
  /** The chalk in it, if it has any. */
  readonly dust: ChalkDust | null
  readonly scale: number
  /** Moves on by `dt` seconds. False once nothing would look different in the next frame. */
  advance(dt: number): boolean
  /** Not now: it waits to start again. False once it is too late, and then it plays on. */
  putOff(): boolean
  /** Jumps to the finished picture, for Reduce Motion. No hit is felt. */
  finish(): void
  resize(room: FinishRoom): void
  down(id: number, x: number, y: number, at: number): void
  /** `at` is the time of the touch, in milliseconds. */
  move(id: number, x: number, y: number, at: number): void
  up(id: number): void
  /** The system took the finger away: not a tap. */
  cancel(): void
  layers(): Layer[]
}

/** The room the drawings were made in: a phone's width, and its height above the words. */
export const DESIGN = { width: 390, height: 610 }

/** How big a drawing is: it fills a phone's width and never outgrows a short window. */
export function finishScale({ width, height }: Pick<FinishRoom, 'width' | 'height'>): number {
  return Math.min(width / DESIGN.width, height / DESIGN.height)
}

/** The room now, on its way to the one it was last told of when words appear below. */
export class EasedRoom {
  constructor(
    public now: FinishRoom,
    private target = now
  ) {}

  get moving() {
    return this.now !== this.target
  }

  /** Words that appear below make it move up a little; a turned phone starts from its new size. */
  resize(room: FinishRoom) {
    const turned = room.width !== this.now.width || room.wordsLeft !== this.now.wordsLeft
    this.target = room
    if (turned || room.height === this.now.height) this.now = room
  }

  step(dt: number) {
    if (!this.moving) return
    const { now, target } = this
    const gap = target.height - now.height
    const share = 1 - Math.exp(-dt * 14)
    this.now =
      Math.abs(gap) < 0.5
        ? target
        : {
            ...now,
            height: now.height + gap * share,
            wordsHeight: now.wordsHeight + (target.wordsHeight - now.wordsHeight) * share,
          }
  }

  settle() {
    this.now = this.target
  }
}

/** A finger that moved less than this tapped. */
export const TAP_SLOP = 9

/** Follows one finger at a time, from down to up. */
export class Finger {
  id = 0
  x = 0
  y = 0
  startX = 0
  startY = 0
  moved = 0
  private at = 0
  private isDown = false

  down(id: number, x: number, y: number, at: number) {
    if (this.isDown) return
    Object.assign(this, { id, x, y, startX: x, startY: y, moved: 0, at, isDown: true })
  }

  /** How far it went since last time and in how many seconds. Null for another finger. */
  move(
    id: number,
    x: number,
    y: number,
    at: number
  ): { dx: number; dy: number; dt: number } | null {
    if (!this.isDown || this.id !== id) return null
    const step = { dx: x - this.x, dy: y - this.y, dt: (at - this.at) / 1000 }
    this.moved = Math.max(this.moved, Math.hypot(x - this.startX, y - this.startY))
    this.x = x
    this.y = y
    this.at = at
    return step
  }

  /** What the finger did, once it is lifted. Null for another finger. */
  up(id: number): 'tap' | 'drag' | null {
    if (!this.isDown || this.id !== id) return null
    this.isDown = false
    return this.moved > TAP_SLOP ? 'drag' : 'tap'
  }

  cancel() {
    this.isDown = false
  }
}
