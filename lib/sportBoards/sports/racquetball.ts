import { SPORT_BOARDS } from '../../drawingSlots'
import type { FieldLine, SportBoardSpec, TintZone } from '../types'

// Portrait 20 × 40 ft walled court, the front wall at the top. The rally runs
// from the receiving line into centre court, then a kill shot low on the front wall.
// 1 ft = k board units.
const k = 12
const cx = 170
const L = cx - 10 * k
const R = cx + 10 * k
const T = 80
const B = T + 40 * k
const service = T + 15 * k
const short = T + 20 * k
const receiving = T + 25 * k
// The walls stand a hand's width outside the floor lines.
const wall = 7

const lines: FieldLine[] = [
  // Floor edges, then the side and back walls drawn dim just outside them.
  { d: `M${L} ${T}V${B}` },
  { d: `M${R} ${T}V${B}` },
  { d: `M${L} ${B}H${R}` },
  {
    d: `M${L - wall} ${T - wall}V${B + wall}H${R + wall}V${T - wall}`,
    tone: 'dim',
    ghost: false,
    over: 0,
    amp: 0.4,
  },
  // Service zone: the service line and the short line.
  { d: `M${L} ${service}H${R}` },
  { d: `M${L} ${short}H${R}` },
  // Doubles service boxes, 18 in from each side wall.
  { d: `M${L + 1.5 * k} ${service}V${short}`, tone: 'dim', ghost: false, over: 0, amp: 0.3 },
  { d: `M${R - 1.5 * k} ${service}V${short}`, tone: 'dim', ghost: false, over: 0, amp: 0.3 },
  // Drive-serve ticks, 3 ft from each side wall.
  { d: `M${L + 3 * k} ${service}V${service + 1.5 * k}`, ghost: false, over: 0, amp: 0.15 },
  { d: `M${R - 3 * k} ${service}V${service + 1.5 * k}`, ghost: false, over: 0, amp: 0.15 },
  // The receiving line is a broken line 5 ft behind the short line.
  { d: `M${L} ${receiving}H${R}`, tone: 'dim', ghost: false, over: 0, amp: 0.3, dash: [7, 7] },
]

const tints: TintZone[] = [
  { d: `M${L} ${T}H${R}V${B}H${L}Z`, opacity: 0.05 },
  { d: `M${L} ${service}H${R}V${short}H${L}Z`, opacity: 0.08 },
  // The front wall itself.
  { d: `M${L - wall} ${T - wall}H${R + wall}V${T}H${L - wall}Z`, opacity: 0.12 },
]

const target = { x: cx - 4.5 * k, y: T + 3 }

export const racquetballBoard: SportBoardSpec = {
  sport: 'racquetball',
  name: 'Racquetball',
  ...SPORT_BOARDS.racquetball,
  firstEvent: 'First game',
  seed: 37,
  tints,
  lines,
  // The front wall is the finish: a thick chalk wall the kill shot lands on.
  finishMarks: [
    { d: `M${L - wall} ${T}H${R + wall}`, ghost: false, over: 0, amp: 0.25, width: 4 },
    {
      d: `M${target.x - 12} ${T + 5}H${target.x + 12}`,
      ghost: false,
      over: 0,
      amp: 0.15,
      width: 2,
    },
  ],
  route: {
    legs: ['M232 400 Q264 352 214 336', 'M214 336 Q150 366 118 330', 'M118 330 Q104 296 148 282'],
    styles: ['cut', 'cut', 'cut'],
    ends: ['split', 'arrow', 'arrow'],
  },
  target,
  shotStop: 6,
  // Keep the whole front wall and both side-wall corners inside stage and paywall frames.
  frameBounds: { x0: L - wall - 6, y0: T - wall - 6, x1: R + wall + 6, y1: receiving + 12 },
  ballProp: { name: 'racquetball', r: 5.5 },
}
