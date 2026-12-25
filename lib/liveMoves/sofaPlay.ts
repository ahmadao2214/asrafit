/** The sofa as the General Fitness streak: a seat for every week. */
import type { Pen } from '../boardInk'
import type { Athlete } from '../exerciseFigure/athlete'
import type { FinishFigure } from '../finish/play'
import type { Streak } from '../streak'
import { boundsOf } from '../streakPicture/bounds'
import { streakColors, type StreakColors } from '../streakPicture/ink'
import { streakLook } from '../streakPicture/look'
import { MOST_SEATS, SOFA_BONES, Sofa } from './sofa'
import { Stage, type Flame } from './stage'
import { ActTouch } from './touch'

/** What is there: the seats they carry, or none while they sit on it, and the fire. */
interface Scene {
  seats: number
  flame: Flame
}

export function sofaScene(streak: Streak): Scene {
  const { fire, marks } = streakLook(streak)
  // Two days trained aren't a week yet, but they are up
  if (marks) return { seats: 1, flame: { kind: 'marks', marks } }
  if (fire === 'none') return { seats: 0, flame: { kind: 'none' } }
  if (fire === 'out') return { seats: 0, flame: { kind: 'ash' } }
  return {
    seats: Math.min(MOST_SEATS, streak.weeks),
    flame: { kind: fire === 'low' ? 'low' : 'burning' },
  }
}

/** The same before today's workout. */
export function sceneBefore(streak: Streak): Scene {
  const { weeks, thisWeek } = streak
  const { trained, toKeep } = thisWeek
  if (streakLook(streak).marks)
    return sofaScene({ ...streak, thisWeek: { toKeep, trained: trained - 1 } })
  // Only the day that keeps the week adds a seat
  if (trained !== toKeep || !weeks) return sofaScene(streak)
  return sofaScene({
    weeks: weeks - 1,
    fire: weeks > 1 ? 'burning' : 'unlit',
    thisWeek: { toKeep, trained: trained - 1 },
  })
}

/** A small picture is drawn at this size, then cropped to what is in it. */
const SMALL_ROOM = { width: 360, height: 240 }
/** How far a small picture shows the fire past the athletes, as a share of their width. */
const SMALL_FIRE = 0.16
/** To measure a drawing: how big it is doesn't depend on them. */
const ANY_COLORS = streakColors('chalkboard', '#000000')

export interface SofaRoom {
  width: number
  height: number
  /** Beside a line of words: only what matters, as large as it fits. */
  small: boolean
}

export class SofaPlay {
  readonly figure: Pick<FinishFigure, 'createRenderer' | 'packed' | 'canvas'>
  /** Points left empty on the left of a small picture. */
  readonly spare: number = 0
  private readonly act: Sofa
  private readonly stage: Stage
  private readonly touch: ActTouch
  /** How much smaller than it was made the picture is shown. */
  private readonly zoom: number = 1
  private resting: boolean
  /** A finger has played with it. What it does by itself is not felt. */
  private played = false
  /** This play was held for, not tapped. */
  private big = false
  /** It was still on the way when we last looked. */
  private going: boolean

  constructor(
    streak: Streak,
    athlete: Athlete,
    private readonly room: SofaRoom,
    /** It makes its move once first. */
    moves: boolean,
    onFeel: (strong: boolean) => void = () => {}
  ) {
    const now = sofaScene(streak)
    const start = moves ? sceneBefore(streak) : now
    this.act = new Sofa(start.seats)
    const { width, height, small } = room
    const view = small
      ? { ...SMALL_ROOM, room: { x: 0, y: 0, ...SMALL_ROOM } }
      : { width, height, room: { x: 0, y: 0, width, height } }
    const stage = new Stage(this.act, SOFA_BONES, athlete, view, (strong) => {
      if (this.played) onFeel(strong)
    })
    this.stage = stage
    this.touch = new ActTouch(this.act)
    this.figure = {
      createRenderer: stage.createRenderer,
      packed: () => stage.packed,
      canvas: ({ width: wide }) => ({ x: 0, width: wide }),
    }
    stage.flame = start.flame
    this.resting = !moves
    this.going = moves
    if (moves) this.begin(start, now)
    if (!small) return

    const all = stage.bounds()
    const past = (all.right - all.left) * SMALL_FIRE
    const fire = boundsOf((pen) => stage.draw(pen, ANY_COLORS, true), '')
    const left = Math.max(all.left - past, Math.min(all.left, fire.left))
    const right = Math.min(all.right + past, Math.max(all.right, fire.right))
    const top = Math.max(all.top - past, Math.min(all.top, fire.top))
    const zoom = Math.min(width / (right - left), height / (all.bottom - top))
    this.zoom = zoom
    this.spare = Math.max(0, width - (right - left) * zoom)
    // Against the right edge, where the words are
    stage.resize({
      width: width / zoom,
      height: height / zoom,
      room: {
        x: width / zoom - right,
        y: height / zoom / 2 - (top + all.bottom) / 2,
        ...SMALL_ROOM,
      },
    })
  }

  private begin(start: Scene, now: Scene) {
    const { act, stage } = this
    const arrive = () => {
      stage.flame = now.flame
    }
    if (start.seats === 0) {
      act.getUp()
      arrive()
    } else act.play(now.seats > start.seats, arrive)
  }

  /** Nothing will change until a finger does something. */
  get still() {
    return this.resting
  }

  /** A finger is on it. */
  get held() {
    return this.act.touched
  }

  advance(seconds: number) {
    const { act, stage } = this
    this.touch.advance(seconds)
    const hot = act.charge
    this.resting = !stage.advance(seconds)
    if (hot > 0.05) this.big = true
    const was = this.going
    this.going = act.going
    if (!was || this.going) return
    stage.flint.end({ big: this.big })
    this.big = false
  }

  draw(pen: Pen, colors: StreakColors) {
    pen.save()
    pen.scale(this.zoom, this.zoom)
    this.stage.draw(pen, colors, this.room.small)
    pen.restore()
  }

  down(id: number, x: number, y: number, at: number) {
    // Not while it makes its own move
    if (!this.played && this.act.busy) return
    // One finger at a time, and a touch is reported twice
    if (this.act.touched) return
    this.played = true
    this.stage.flint.touch(this.going)
    this.touch.down(id, x, y, at)
    this.going = true
    this.stage.wake()
    this.resting = false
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
    // What never started to move has no end either
    this.going = this.act.going
  }
}
