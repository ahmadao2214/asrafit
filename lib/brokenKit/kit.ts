/**
 * What every broken-kit drawing gets: the board to draw on, the moment to draw,
 * and the pen. Angles are in radians, times in milliseconds.
 */
import type { BoardInk, Pen } from '../boardInk/pen'
import { rgba } from '../boardInk/pen'

export interface KitMoment {
  /** Since the kit started breaking, or since the fix started. */
  ms: number
  /** Whether Try again is running, which mends the kit. */
  fixing: boolean
  /** A clock that never restarts, for what keeps moving: water, a loose lace. */
  clock: number
  /** Reduce Motion: only the finished picture. */
  still: boolean
}

export interface KitBoard {
  width: number
  /** How far down the floor line is. */
  floor: number
  colors: BoardInk
  /** The CSS color behind the drawing, for shapes that hide what is behind them. */
  ground: string
}

export type Kit = (pen: Pen, board: KitBoard, moment: KitMoment) => void

export interface Scene {
  pen: Pen
  moment: KitMoment
  colors: BoardInk
  /** `colors.ink`, `colors.mark` and the ground as solid CSS colors. */
  ink: string
  mark: string
  ground: string
}

/**
 * A kit drawn around x = 0 with the floor at y = 0 and up negative. `width` and
 * `height` are the room it needs; it is scaled to fit the board.
 */
export function sceneKit(width: number, height: number, draw: (scene: Scene) => void): Kit {
  return (pen, board, moment) => {
    const { colors, ground } = board
    const scale = Math.min((board.width - 36) / width, (board.floor - 14) / height, 1.2)
    pen.save()
    pen.translate(board.width / 2, board.floor - 1)
    pen.scale(scale, scale)
    draw({ pen, moment, colors, ink: rgba(colors.ink), mark: rgba(colors.mark), ground })
    pen.restore()
  }
}
