import { SPORT_BOARDS } from '../../drawingSlots'
import type { ChalkDot, FieldLine, SportBoardSpec, TintZone } from '../types'

// Vertical field: 70 yd playing field between two 20 yd end zones, 40 yd
// wide, the attacking end zone at the top. 1 yd = k board units.
const k = 5.6
const cx = 170
const L = cx - 20 * k
const R = cx + 20 * k
const T = 48
const zone = 20 * k
const lineTop = T + zone
const lineBot = lineTop + 70 * k
const B = lineBot + zone
const half = lineTop + 35 * k
// The brick mark sits 20 yd out from each end-zone line.
const brick = 20 * k

const tints: TintZone[] = [
  { d: `M${L} ${T}H${R}V${lineTop}H${L}Z`, opacity: 0.1 },
  { d: `M${L} ${lineTop}H${R}V${lineBot}H${L}Z`, opacity: 0.04 },
  { d: `M${L} ${lineBot}H${R}V${B}H${L}Z`, opacity: 0.08 },
]

const lines: FieldLine[] = [
  { d: `M${L} ${T}H${R}` },
  { d: `M${R} ${T}V${B}` },
  { d: `M${L} ${T}V${B}` },
  { d: `M${L} ${B}H${R}` },
  { d: `M${L} ${lineBot}H${R}` },
  // Midfield: a tick in from each sideline and one at the centre.
  { d: `M${L} ${half}H${L + 6}`, over: 0, ghost: false, amp: 0 },
  { d: `M${R - 6} ${half}H${R}`, over: 0, ghost: false, amp: 0 },
  { d: `M${cx - 3} ${half}H${cx + 3}`, over: 0, ghost: false, amp: 0 },
]
// The brick marks: a small chalk X 20 yd out from each end zone.
for (const y of [lineTop + brick, lineBot - brick]) {
  lines.push(
    { d: `M${cx - 4} ${y - 4}L${cx + 4} ${y + 4}`, over: 0, ghost: false, amp: 0.2 },
    { d: `M${cx + 4} ${y - 4}L${cx - 4} ${y + 4}`, over: 0, ghost: false, amp: 0.2 }
  )
}
// Cones on the four corners of each end zone.
const dots: ChalkDot[] = []
for (const y of [T, lineTop, lineBot, B]) for (const x of [L, R]) dots.push({ x, y, r: 2.2 })

// The finish: the front line of the top end zone.
const finishMarks: FieldLine[] = [{ d: `M${L} ${lineTop}H${R}`, ghost: false }]

export const ultimateFrisbeeBoard: SportBoardSpec = {
  sport: 'ultimate-frisbee',
  name: 'Ultimate Frisbee',
  ...SPORT_BOARDS['ultimate-frisbee'],
  firstEvent: 'First game',
  seed: 61,
  tints,
  lines,
  dots,
  finishMarks,
  // A cutter clears out from the stack, breaks back under, then goes deep for the end zone.
  route: {
    legs: ['M96 380 Q80 322 120 282', 'M120 282 Q200 306 240 250', 'M240 250 Q262 200 196 178'],
    styles: ['cut', 'cut', 'cut'],
    ends: ['split', 'arrow', 'arrow'],
  },
  // The catch, deep in the end zone.
  target: { x: cx, y: T + zone * 0.45 },
  shotStop: 6,
  // Keep the whole top end zone and both sidelines inside stage and paywall frames.
  frameBounds: { x0: L - 6, y0: T - 6, x1: R + 6, y1: 392 },
  ballProp: { name: 'flying disc', r: 8 },
}
