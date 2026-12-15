import { SPORT_BOARDS } from '../../drawingSlots'
import type { ChalkDot, FieldLine, SportBoardSpec, TintZone } from '../types'

// Vertical field, 110 × 60 yd, the attacking goal and its crease at the top.
// 1 yd = k board units.
const k = 316 / 60
const L = 12
const R = 328
const T = 56
const B = T + 110 * k
const cx = 170
const half = T + 55 * k
const arc = (r: number, x: number, y: number, large = 0, sweep = 0) =>
  `A${r} ${r} 0 ${large} ${sweep} ${x} ${y}`
const ring = (x: number, y: number, r: number) =>
  `M${x - r} ${y}${arc(r, x + r, y, 1, 1)}${arc(r, x - r, y, 1, 1)}`

// Goals stand 15 yd in from each end line; the crease is a 9 ft circle.
const goalIn = 15 * k
const crease = 3 * k
const mouth = k // 6 ft wide goal
const netD = (7 / 3) * k
// Restraining lines 20 yd from midfield; the attack box sits 10 yd in from each sideline.
const restrain = 35 * k
const boxIn = 10 * k
const topGoal = T + goalIn

const tints: TintZone[] = [
  { d: `M${L} ${T}H${R}V${B}H${L}Z`, opacity: 0.04 },
  { d: `M${L + boxIn} ${T}H${R - boxIn}V${T + restrain}H${L + boxIn}Z`, opacity: 0.06 },
  { d: `M${L + boxIn} ${B - restrain}H${R - boxIn}V${B}H${L + boxIn}Z`, opacity: 0.06 },
  { d: ring(cx, topGoal, crease), opacity: 0.1 },
  { d: ring(cx, B - goalIn, crease), opacity: 0.08 },
]

const lines: FieldLine[] = [
  { d: `M${L} ${T}H${R}` },
  { d: `M${R} ${T}V${B}` },
  { d: `M${L} ${T}V${B}` },
  { d: `M${L} ${B}H${R}` },
  { d: `M${L} ${half}H${R}` },
  // The face-off X.
  { d: `M${cx - 5} ${half - 5}L${cx + 5} ${half + 5}`, over: 0, ghost: false },
  { d: `M${cx + 5} ${half - 5}L${cx - 5} ${half + 5}`, over: 0, ghost: false },
]
// Wing lines: 10 yd long, 20 yd either side of the face-off.
for (const x of [cx - 20 * k, cx + 20 * k]) {
  lines.push({ d: `M${x} ${half - 5 * k}V${half + 5 * k}`, ghost: false })
}
const dots: ChalkDot[] = [{ x: cx, y: half, r: 1.4 }]
const finishMarks: FieldLine[] = []
for (const end of [1, -1] as const) {
  const base = end === 1 ? T : B
  const y = (v: number) => base + end * v
  const gy = y(goalIn)
  lines.push(
    // Restraining line and the attack box.
    { d: `M${L} ${y(restrain)}H${R}` },
    { d: `M${L + boxIn} ${base}V${y(restrain)}`, tone: 'dim', ghost: false },
    { d: `M${R - boxIn} ${base}V${y(restrain)}`, tone: 'dim', ghost: false }
  )
  // The goal: the line across the crease and the net folding back toward the end line.
  const goal: FieldLine = {
    d: `M${cx - mouth / 2} ${gy}L${cx} ${gy - end * netD}L${cx + mouth / 2} ${gy}Z`,
    amp: 0.25,
    ghost: false,
  }
  const creaseLine: FieldLine = { d: ring(cx, gy, crease), amp: 0.35, ghost: false }
  if (end === 1) finishMarks.push(creaseLine, goal)
  else lines.push(creaseLine, goal)
}

export const lacrosseBoard: SportBoardSpec = {
  sport: 'lacrosse',
  name: 'Lacrosse',
  ...SPORT_BOARDS.lacrosse,
  firstEvent: 'First game',
  seed: 31,
  tints,
  lines,
  dots,
  finishMarks,
  // A cradled carry up the right alley, a split dodge back across the top, then the cut to the crease.
  route: {
    legs: ['M272 398 Q300 332 254 282', 'M254 282 Q170 330 92 272', 'M92 272 Q62 214 130 192'],
    styles: ['dribble', 'cut', 'cut'],
    ends: ['split', 'arrow', 'arrow'],
  },
  // Into the goal mouth.
  target: { x: cx, y: topGoal - 2 },
  shotStop: 6,
  // Keep the top end line, the attack box and both sidelines inside stage and paywall frames.
  frameBounds: { x0: L - 4, y0: T - 6, x1: R + 4, y1: 406 },
  ballProp: { name: 'lacrosse ball', r: 5 },
}
