import { SPORT_BOARDS } from '../../drawingSlots'
import type { FieldLine, SportBoardSpec } from '../types'

// A 12 × 12 m FIG spring floor inside a 14 m tinted out-of-bounds carpet:
// crisp corner L-ticks, dashed diagonal tumbling guides, center crosshair,
// and an in-bounds landing-mat target box in the top-right corner.
// The 3-leg diagonal tumbling pass stays 100% inside the 12 m floor and sticks
// dead-center inside the landing box. 1 m = m board units.
const L = 20
const R = 320
const T = 70
const B = 370
const m = (R - L) / 14
const iL = L + m
const iR = R - m
const iT = T + m
const iB = B - m
const cx = (iL + iR) / 2
const cy = (iT + iB) / 2
const rect = (x0: number, y0: number, x1: number, y1: number) => `M${x0} ${y0}H${x1}V${y1}H${x0}Z`

// Top-right in-bounds landing-mat target box, tucked cleanly inside the 12 m boundary.
const matPad = 0.28 * m
const matSize = 2.6 * m
const mx0 = iR - matPad - matSize
const mx1 = iR - matPad
const my0 = iT + matPad
const my1 = iT + matPad + matSize
const lx = (mx0 + mx1) / 2
const ly = (my0 + my1) / 2
const stickR = 16

const lines: FieldLine[] = [
  // Outer 14 m carpet border and 12 × 12 m spring floor boundary.
  { d: rect(L, T, R, B), tone: 'dim', ghost: false, amp: 0.4 },
  { d: rect(iL, iT, iR, iB), amp: 0.4, width: 2.2 },
  // Subtle dashed corner-to-corner tumbling diagonal guides.
  { d: `M${iL} ${iB}L${iR} ${iT}`, tone: 'dim', ghost: false, over: 0, amp: 0, dash: [6, 5] },
  { d: `M${iL} ${iT}L${iR} ${iB}`, tone: 'dim', ghost: false, over: 0, amp: 0, dash: [6, 5] },
  // Center crosshair where the diagonals meet.
  { d: `M${cx - 7} ${cy}H${cx + 7}`, ghost: false, over: 0, amp: 0.1 },
  { d: `M${cx} ${cy - 7}V${cy + 7}`, ghost: false, over: 0, amp: 0.1 },
  // Bottom-left starting corner bracket (inside the 12 m floor).
  {
    d: `M${iL + 10} ${iB - 28}V${iB - 10}H${iL + 28}`,
    tone: 'dim',
    ghost: false,
    over: 0,
    amp: 0.15,
    width: 1.4,
  },
]

// Out-of-bounds L-ticks at each corner, pointing out into the 1 m carpet border.
for (const [x, y, sx, sy] of [
  [iL, iT, -1, -1],
  [iR, iT, 1, -1],
  [iL, iB, -1, 1],
  [iR, iB, 1, 1],
] as const) {
  const t = 0.55 * m
  lines.push({
    d: `M${x + sx * t} ${y}L${x + sx * t} ${y + sy * t}L${x} ${y + sy * t}`,
    ghost: false,
    over: 0,
    amp: 0.2,
  })
}

// Points along the bottom-left → top-right main diagonal (x + y = iL + iB).
// Negative `off` lifts perpendicular up-left; positive `off` dips down-right.
const diag = (d: number, off = 0) => ({ x: iL + d + off, y: iB - d + off })
const p0 = diag(24)
const p1 = diag(86)
const p2 = diag(144)
const p3 = diag(200)
const c1 = diag(56, -7)
const c2a = diag(105, 16)
const c2b = diag(126, -16)
const c3 = diag(172, 16)

export const gymnasticsBoard: SportBoardSpec = {
  sport: 'gymnastics',
  name: 'Gymnastics',
  ...SPORT_BOARDS.gymnastics,
  firstEvent: 'First meet',
  seed: 41,
  tints: [
    // 1 m out-of-bounds border strip.
    { d: rect(L, T, R, B) + rect(iL, iT, iR, iB), opacity: 0.2, evenOdd: true },
    // 12 × 12 m spring floor surface.
    { d: rect(iL, iT, iR, iB), opacity: 0.06 },
    // Top-right in-bounds landing-mat target zone.
    { d: rect(mx0, my0, mx1, my1), opacity: 0.14 },
  ],
  lines,
  finishMarks: [
    // Crisp landing-mat target box inside the top-right corner.
    { d: rect(mx0, my0, mx1, my1), ghost: false, over: 0, amp: 0.25, width: 2.8 },
    // Dashed inner stick-landing target ring framing the athlete's stick spot.
    {
      d: `M${lx - stickR} ${ly}A${stickR} ${stickR} 0 1 0 ${lx + stickR} ${ly}A${stickR} ${stickR} 0 1 0 ${lx - stickR} ${ly}Z`,
      ghost: false,
      over: 0,
      amp: 0.15,
      width: 1.6,
      dash: [4, 3],
    },
  ],
  route: {
    // Leg 1: corner sprint/hurdle. Leg 2: rhythmic center handspring/whip bounce.
    // Leg 3: high-amplitude final pass sticking cleanly inside the top-right landing box.
    legs: [
      `M${p0.x} ${p0.y} Q${c1.x} ${c1.y} ${p1.x} ${p1.y}`,
      `M${p1.x} ${p1.y} C${c2a.x} ${c2a.y} ${c2b.x} ${c2b.y} ${p2.x} ${p2.y}`,
      `M${p2.x} ${p2.y} Q${c3.x} ${c3.y} ${p3.x} ${p3.y}`,
    ],
    styles: ['cut', 'cut', 'cut'],
    ends: ['split', 'split', 'arrow'],
  },
  // Stick the landing dead-center inside the in-bounds top-right landing box.
  runOut: { x: lx, y: ly },
  // Keep the whole 14 m carpet inside stage and paywall frames.
  frameBounds: { x0: L - 6, y0: T - 6, x1: R + 6, y1: B + 6 },
}
