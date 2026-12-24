import { SPORT_MARKS, type SportMarkLayer } from './sportMarks'

/**
 * Things that only show up for a move: what hits the ball, and what the hit
 * leaves in the air. Same 100-unit grid as the marks. A stick or a bat is held
 * at 72,9 and meets a ball at 72,80.
 */
export interface MovePropLayer {
  /** `cut` is a hole through to the board, and `spark` a line in the words colour. */
  kind: 'body' | 'ink' | 'cut' | 'spark'
  d: string
  evenOdd?: boolean
}
export type MoveLayer = SportMarkLayer | MovePropLayer

export const RACKET: readonly MovePropLayer[] = [
  {
    kind: 'body',
    d: 'M58 -2A22 27 0 1 0 102 -2A22 27 0 1 0 58 -2ZM63 -2A17 22 0 1 0 97 -2A17 22 0 1 0 63 -2Z',
    evenOdd: true,
  },
  { kind: 'ink', d: 'M72 -20V16M80 -23V19M88 -20V16M64 -10H96M64 -1H96M65 8H95' },
  { kind: 'body', d: 'M77 24H83V62H77Z' },
]
export const GOLF_CLUB: readonly MovePropLayer[] = [
  { kind: 'ink', d: 'M50 -46L36 30' },
  { kind: 'body', d: 'M39 26Q44 30 43 42Q42 51 32 51H16Q8 51 9 45Q12 34 24 31Z' },
]
export const HOCKEY_STICK: readonly MovePropLayer[] = [
  {
    kind: 'body',
    d: 'M69 6L75 8L55 74Q54 80 47 82L25 87Q21 88 21 84.5Q21 81 25 80L44 74Q47 73 48 70Z',
  },
]
const BAT: readonly MovePropLayer[] = [
  {
    kind: 'body',
    d: 'M69.5 6H74.5L75.5 30Q80 50 79 74Q78 82 72 82Q66 82 65 74Q64 50 68.5 30Z',
  },
]
/** The runner going round the track. */
export const RUNNER: readonly MovePropLayer[] = [
  { kind: 'cut', d: 'M44 0A6 6 0 1 0 56 0A6 6 0 1 0 44 0Z' },
]
/** The air a punch leaves in front of the glove. */
export const PUNCH_LINES: readonly MovePropLayer[] = [
  { kind: 'spark', d: 'M100 26L112 18M104 43H119M100 61L112 69' },
]

/** What sends the ball to the next position. */
export type PositionTool = 'bat' | 'stick' | 'slap'
export const POSITION_TOOLS: Readonly<Record<PositionTool, readonly MoveLayer[]>> = {
  bat: BAT,
  stick: SPORT_MARKS['field-hockey'].slice(0, 2),
  slap: HOCKEY_STICK,
}
