import { SPORT_BOARDS } from '../../drawingSlots'
import type { FieldLine, SportBoardSpec } from '../types'

// A 10 m dojo floor of woven 1 × 2 m tatami panels (traditional alternating
// shugijiki layout, never brick bond), a bold octagonal competition ring inside
// the outer safety margin, four dojo corner brackets, opposing bow/stance lines
// facing across centre, and an angular centre clash mark. All footwork stays
// inside the octagon and drives into the centre exchange. 1 m = m board units.
const L = 25
const R = 315
const T = 85
const B = 375
const m = (R - L) / 10
const cx = (L + R) / 2
const cy = (T + B) / 2
const a = 104 // Octagon apothem (flat-to-flat half-width).
const s = 43 // Octagon half-side length (a * tan(22.5°)).
const dR = 18 // Centre clash diamond radius.

const rect = (x0: number, y0: number, x1: number, y1: number) => `M${x0} ${y0}H${x1}V${y1}H${x0}Z`
const octagon = (ap: number, hs: number) =>
  `M${cx - hs} ${cy - ap}L${cx + hs} ${cy - ap}L${cx + ap} ${cy - hs}L${cx + ap} ${cy + hs}L${cx + hs} ${cy + ap}L${cx - hs} ${cy + ap}L${cx - ap} ${cy + hs}L${cx - ap} ${cy - hs}Z`
const diamond = (r: number) => `M${cx} ${cy - r}L${cx + r} ${cy}L${cx} ${cy + r}L${cx - r} ${cy}Z`

const lines: FieldLine[] = [{ d: rect(L, T, R, B), amp: 0.5 }]
// Subtle woven tatami joinery: 2 m module grid split alternately into horizontal
// and vertical 1 × 2 m tatami mats so the floor reads as tatami, never brick.
for (let i = 1; i < 5; i++) {
  lines.push({
    d: `M${L} ${T + i * 2 * m}H${R}`,
    tone: 'ghost',
    ghost: false,
    over: 0,
    amp: 0.15,
    width: 0.85,
  })
  lines.push({
    d: `M${L + i * 2 * m} ${T}V${B}`,
    tone: 'ghost',
    ghost: false,
    over: 0,
    amp: 0.15,
    width: 0.85,
  })
}
for (let row = 0; row < 5; row++) {
  for (let col = 0; col < 5; col++) {
    const x0 = L + col * 2 * m
    const y0 = T + row * 2 * m
    if ((row + col) % 2 === 0) {
      lines.push({
        d: `M${x0} ${y0 + m}H${x0 + 2 * m}`,
        tone: 'ghost',
        ghost: false,
        over: 0,
        amp: 0.15,
        width: 0.85,
      })
    } else {
      lines.push({
        d: `M${x0 + m} ${y0}V${y0 + 2 * m}`,
        tone: 'ghost',
        ghost: false,
        over: 0,
        amp: 0.15,
        width: 0.85,
      })
    }
  }
}
// Bold octagonal dojo competition ring over the tatami seams.
lines.push({ d: octagon(a, s), amp: 0.4, width: 2.8 })
// Crisp corner brackets in the four safety corners of the dojo floor.
for (const [sx, sy] of [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
] as const) {
  const x = cx + sx * (R - cx - 12)
  const y = cy + sy * (B - cy - 12)
  lines.push({
    d: `M${x - sx * 16} ${y}L${x} ${y}L${x} ${y - sy * 16}`,
    ghost: false,
    over: 0,
    amp: 0.15,
    width: 1.8,
  })
}
// Opposing bow / stance lines facing each other across the centre clash zone.
for (const sign of [-1, 1]) {
  lines.push({
    d: `M${cx - 14} ${cy + sign * 42}H${cx + 14}`,
    ghost: false,
    over: 0,
    amp: 0.2,
    width: 2.6,
  })
}
// Referee's mark near the top flat of the competition ring.
lines.push({ d: `M${cx - 9} ${cy - 88}H${cx + 9}`, tone: 'dim', ghost: false, over: 0, amp: 0.15 })

export const martialArtsBoard: SportBoardSpec = {
  sport: 'martial-arts',
  name: 'Martial Arts',
  ...SPORT_BOARDS['martial-arts'],
  firstEvent: 'First meet',
  seed: 31,
  tints: [
    // Outer safety margin between the tatami edge and the octagonal ring.
    { d: rect(L, T, R, B) + octagon(a, s), opacity: 0.18, evenOdd: true },
    { d: octagon(a, s), opacity: 0.06 },
    { d: diamond(dR), opacity: 0.14 },
  ],
  lines,
  // Centre match / clash diamond with flanking engagement ticks in marker paint.
  finishMarks: [
    { d: diamond(dR), ghost: false, over: 0, amp: 0.2, width: 2.6 },
    { d: `M${cx - dR - 14} ${cy}H${cx - dR - 4}`, ghost: false, over: 0, amp: 0.15, width: 2.6 },
    { d: `M${cx + dR + 4} ${cy}H${cx + dR + 14}`, ghost: false, over: 0, amp: 0.15, width: 2.6 },
  ],
  route: {
    // Centripetal martial arts exchange inside the octagon: bow-in guard entry
    // from lower stance, off-angle sidestep pivot around the right flank,
    // decisive counter-strike / throw drive straight into the centre clash mark.
    legs: [
      `M${cx - 50} ${cy + 56} Q${cx - 12} ${cy + 68} ${cx + 36} ${cy + 54}`,
      `M${cx + 36} ${cy + 54} Q${cx + 86} ${cy - 4} ${cx + 52} ${cy - 70}`,
      `M${cx + 52} ${cy - 70} Q${cx + 20} ${cy - 54} ${cx - 1} ${cy - 19}`,
    ],
    styles: ['cut', 'cut', 'cut'],
    ends: ['split', 'split', 'arrow'],
  },
  runOut: { x: cx, y: cy },
  // Keep the whole tatami floor inside stage and paywall frames.
  frameBounds: { x0: L - 6, y0: T - 6, x1: R + 6, y1: B + 6 },
}
