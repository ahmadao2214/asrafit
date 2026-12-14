import { SPORT_BOARDS } from '../../drawingSlots'
import type { FieldLine, SportBoardSpec } from '../types'

// A 12 m square wrestling mat: the 9 m protection circle, the 7 m central
// wrestling circle inside it (the tinted passivity band between them), the
// subtle 3 m starting ring, wrestler corner marks, and the highlighted centre
// control ring with parallel starting lines. The play stays strictly inside
// the wrestling circle and drives into centre control. 1 m = m board units.
const L = 20
const R = 320
const T = 80
const B = 380
const m = (R - L) / 12
const cx = (L + R) / 2
const cy = (T + B) / 2
const rOut = 4.5 * m
const rIn = 3.5 * m
const rStart = 1.5 * m
const rCentre = 0.64 * m
const circle = (r: number) =>
  `M${cx - r} ${cy}A${r} ${r} 0 1 1 ${cx + r} ${cy}A${r} ${r} 0 1 1 ${cx - r} ${cy}Z`

const lines: FieldLine[] = [
  // Mat edge.
  { d: `M${L} ${T}H${R}V${B}H${L}Z`, amp: 0.5 },
  // 9 m protection circle and the bold 7 m central wrestling circle.
  { d: circle(rOut), amp: 0.5 },
  { d: circle(rIn), amp: 0.5, width: 2.6 },
  // Subtle 3 m inner starting circle framing the centre exchange zone.
  { d: circle(rStart), tone: 'dim', ghost: false, amp: 0.25, dash: [5, 4] },
]
// Corner marks: the two wrestlers' opposing corners, diagonal brackets outside the circle.
for (const [sx, sy] of [
  [-1, -1],
  [1, 1],
] as const) {
  const x = cx + sx * 5.1 * m
  const y = cy + sy * 5.1 * m
  lines.push({
    d: `M${x - sx * 0.7 * m} ${y}L${x} ${y}L${x} ${y - sy * 0.7 * m}`,
    tone: 'dim',
    ghost: false,
    over: 0,
    amp: 0.2,
  })
}

export const wrestlingBoard: SportBoardSpec = {
  sport: 'wrestling',
  name: 'Wrestling',
  ...SPORT_BOARDS.wrestling,
  firstEvent: 'First meet',
  seed: 23,
  tints: [
    { d: `M${L} ${T}H${R}V${B}H${L}Z`, opacity: 0.07 },
    { d: circle(rOut) + circle(rIn), opacity: 0.2, evenOdd: true },
    { d: circle(rCentre), opacity: 0.14 },
  ],
  lines,
  // Centre control ring and the two parallel starting lines in marker paint.
  finishMarks: [
    { d: circle(rCentre), ghost: false, amp: 0.25, width: 2.8 },
    {
      d: `M${cx - 0.56 * m} ${cy - 1.2 * m}H${cx + 0.56 * m}`,
      ghost: false,
      over: 0,
      amp: 0.2,
      width: 2.4,
    },
    {
      d: `M${cx - 0.56 * m} ${cy + 1.2 * m}H${cx + 0.56 * m}`,
      ghost: false,
      over: 0,
      amp: 0.2,
      width: 2.4,
    },
  ],
  route: {
    // Centripetal takedown sequence inside the 7 m circle: stance entry along the
    // lower arc, level-change angle cut around the right flank, explosive drive
    // into centre control.
    legs: [
      `M${cx - 58} ${cy + 42} Q${cx - 24} ${cy + 72} ${cx + 26} ${cy + 64}`,
      `M${cx + 26} ${cy + 64} Q${cx + 96} ${cy + 24} ${cx + 54} ${cy - 54}`,
      `M${cx + 54} ${cy - 54} Q${cx + 28} ${cy - 24} ${cx - 1} ${cy - 16}`,
    ],
    styles: ['cut', 'cut', 'cut'],
    ends: ['split', 'split', 'arrow'],
  },
  runOut: { x: cx, y: cy },
  // Keep the whole square mat inside stage and paywall frames.
  frameBounds: { x0: L - 6, y0: T - 6, x1: R + 6, y1: B + 6 },
}
