import { SPORT_BOARDS } from '../../drawingSlots'
import type { FieldLine, SportBoardSpec } from '../types'

// Portrait 25 m pool, six lanes, the touch wall and starting blocks at the
// top. The pool fills the top of the board, like the track oval.
// 1 m = m board units.
const L = 26
const R = 314
const T = 76
const B = 380
const m = (B - T) / 25
const laneW = (R - L) / 6
const ropes = [1, 2, 3, 4, 5].map((i) => L + i * laneW)
const centres = [0, 1, 2, 3, 4, 5].map((i) => L + (i + 0.5) * laneW)

const lines: FieldLine[] = [
  { d: `M${L} ${T}H${R}` },
  { d: `M${R} ${T}V${B}` },
  { d: `M${L} ${T}V${B}` },
  { d: `M${L} ${B}H${R}` },
]
// Lane ropes: a dashed line of floats.
for (const x of ropes)
  lines.push({
    d: `M${x} ${T}V${B}`,
    tone: 'dim',
    ghost: false,
    over: 0,
    amp: 0.3,
    dash: [4, 4],
    width: 2,
  })
// Backstroke flags 5 m from each wall: a dashed line with pennants.
for (const y of [T + 5 * m, B - 5 * m]) {
  lines.push({ d: `M${L} ${y}H${R}`, tone: 'dim', ghost: false, over: 0, dash: [2, 6] })
  for (const x of centres)
    lines.push({
      d: `M${x - 5} ${y}L${x} ${y + 6}L${x + 5} ${y}`,
      tone: 'dim',
      ghost: false,
      over: 0,
      amp: 0.2,
    })
}
// T-marks on the pool bottom, 2 m short of each wall.
for (const x of centres) {
  lines.push({ d: `M${x} ${T + 2 * m}V${B - 2 * m}`, tone: 'dim', ghost: false, over: 0, amp: 0.3 })
  lines.push({ d: `M${x - 7} ${T + 2 * m}H${x + 7}`, tone: 'dim', ghost: false, over: 0, amp: 0.2 })
  lines.push({ d: `M${x - 7} ${B - 2 * m}H${x + 7}`, tone: 'dim', ghost: false, over: 0, amp: 0.2 })
}
// Starting blocks on the deck above the touch wall.
for (const x of centres)
  lines.push({
    d: `M${x - 10} ${T - 4}V${T - 14}H${x + 10}V${T - 4}`,
    ghost: false,
    over: 0,
    amp: 0.3,
  })

// Lane 4: three swims a lane-third apart, flip turn at each wall.
const lane = centres[3]
const a = lane - 14
const b = lane
const c = lane + 14

export const swimmingBoard: SportBoardSpec = {
  sport: 'swimming',
  name: 'Swimming',
  ...SPORT_BOARDS.swimming,
  firstEvent: 'First meet',
  seed: 11,
  tints: [
    { d: `M${L} ${T}H${R}V${B}H${L}Z`, opacity: 0.1 },
    { d: `M${ropes[2]} ${T}H${ropes[3]}V${B}H${ropes[2]}Z`, opacity: 0.06 },
  ],
  lines,
  // The touch pad in lane 4 is the finish.
  finishMarks: [
    { d: `M${ropes[2] + 3} ${T + 3}H${ropes[3] - 3}`, ghost: false, over: 0, amp: 0.2, width: 3.2 },
  ],
  route: {
    legs: [
      `M${a} ${B - 14} V${T + 20}`,
      `M${a} ${T + 20} A7 7 0 0 1 ${b} ${T + 20} V${B - 16}`,
      `M${b} ${B - 16} A7 7 0 0 0 ${c} ${B - 16} V${T + 7}`,
    ],
    styles: ['cut', 'cut', 'cut'],
    ends: ['split', 'split', 'screen'],
  },
  runOut: { x: c, y: T + 16 },
  // Keep the starting blocks at the top and all four pool walls inside stage and paywall frames.
  frameBounds: { x0: L - 6, y0: T - 18, x1: R + 6, y1: B + 8 },
}
