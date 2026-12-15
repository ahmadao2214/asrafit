import { SPORT_BOARDS } from '../../drawingSlots'
import type { FieldLine, Pt, SportBoardSpec } from '../types'

// Portrait par 4 that doglegs right: the tee box at the bottom, the fairway
// ribbon bending up and over, two bunkers guarding the approach, and the
// contoured green at the top with the cup, flagstick and pennant.

type Cubic = readonly [Pt, Pt, Pt, Pt]
const P = (x: number, y: number): Pt => ({ x, y })
// The fairway's spine, tee to green.
const spine: Cubic = [P(122, 378), P(104, 286), P(132, 214), P(206, 168)]
const at = ([a, b, c, e]: Cubic, t: number): Pt => {
  const u = 1 - t
  return {
    x: u * u * u * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t * t * t * e.x,
    y: u * u * u * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t * t * t * e.y,
  }
}
// Half-width along the spine: narrow off the tee, widest in the landing zone, pinched at the approach.
const half = (t: number) => 14 + 22 * Math.sin(Math.PI * Math.min(1, t * 1.15))
const N = 24
const side = (sgn: 1 | -1): Pt[] =>
  Array.from({ length: N + 1 }, (_, i) => {
    const t = i / N
    const p = at(spine, t)
    const a = at(spine, Math.max(0, t - 0.01))
    const b = at(spine, Math.min(1, t + 0.01))
    const m = Math.hypot(b.x - a.x, b.y - a.y) || 1
    const w = half(t) * sgn
    return { x: p.x + ((b.y - a.y) / m) * w, y: p.y - ((b.x - a.x) / m) * w }
  })
const poly = (pts: Pt[]) =>
  pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('')
const left = side(1)
const right = side(-1)
const fairway = poly([...left, ...right.slice().reverse()]) + 'Z'

/** A soft, lopsided closed blob (green, bunkers). */
function blob(cx: number, cy: number, rx: number, ry: number, lean: number, pinch = 0): string {
  const k = 0.5523
  const t = { x: cx + lean, y: cy - ry }
  const r = { x: cx + rx, y: cy + pinch }
  const b = { x: cx - lean, y: cy + ry }
  const l = { x: cx - rx, y: cy - pinch }
  return [
    `M${t.x} ${t.y}`,
    `C${t.x + rx * k} ${t.y} ${r.x} ${r.y - ry * k} ${r.x} ${r.y}`,
    `C${r.x} ${r.y + ry * k} ${b.x + rx * k} ${b.y} ${b.x} ${b.y}`,
    `C${b.x - rx * k} ${b.y} ${l.x} ${l.y + ry * k} ${l.x} ${l.y}`,
    `C${l.x} ${l.y - ry * k} ${t.x - rx * k} ${t.y} ${t.x} ${t.y}Z`,
  ].join('')
}

const green = { x: 214, y: 116 }
const cup = { x: 222, y: 108 }
const tee = { x0: 106, x1: 140, y0: 380, y1: 402 }

const lines: FieldLine[] = [
  // Fairway edges.
  { d: poly(left), tone: 'dim', ghost: false, amp: 0.6, over: 0 },
  { d: poly(right), tone: 'dim', ghost: false, amp: 0.6, over: 0 },
  // Tee box and its markers.
  { d: `M${tee.x0} ${tee.y0}H${tee.x1}V${tee.y1}H${tee.x0}Z`, ghost: false, over: 0, amp: 0.3 },
  // The green and its fringe.
  { d: blob(green.x, green.y, 50, 36, 6, 3) },
  { d: blob(green.x, green.y, 58, 44, 7, 3), tone: 'dim', ghost: false, dash: [3, 5], amp: 0.4 },
  // A tier line across the green.
  {
    d: `M${green.x - 38} ${green.y + 14}Q${green.x} ${green.y - 2} ${green.x + 40} ${green.y + 18}`,
    tone: 'dim',
    ghost: false,
    over: 0,
    amp: 0.3,
  },
  // Bunkers guarding the approach, front left and front right.
  { d: blob(150, 156, 18, 11, -4, 3), ghost: false, amp: 0.4 },
  { d: blob(268, 158, 15, 10, 3, -2), ghost: false, amp: 0.4 },
  // A fairway bunker at the corner of the dogleg.
  { d: blob(176, 258, 13, 8, 2, 2), tone: 'dim', ghost: false, amp: 0.3 },
  // 150-yard stake on the fairway edge.
  {
    d: `M${right[12].x.toFixed(1)} ${right[12].y.toFixed(1)}l8 -3`,
    tone: 'dim',
    ghost: false,
    over: 0,
    amp: 0,
  },
]

export const golfBoard: SportBoardSpec = {
  sport: 'golf',
  name: 'Golf',
  ...SPORT_BOARDS.golf,
  firstEvent: 'First meet',
  seed: 43,
  tints: [
    { d: fairway, opacity: 0.08 },
    { d: blob(green.x, green.y, 50, 36, 6, 3), opacity: 0.16 },
    { d: blob(150, 156, 18, 11, -4, 3), opacity: 0.12 },
    { d: blob(268, 158, 15, 10, 3, -2), opacity: 0.12 },
    { d: blob(176, 258, 13, 8, 2, 2), opacity: 0.08 },
    { d: `M${tee.x0} ${tee.y0}H${tee.x1}V${tee.y1}H${tee.x0}Z`, opacity: 0.12 },
  ],
  lines,
  dots: [
    { x: tee.x0 + 7, y: tee.y0 + 6, r: 1.8 },
    { x: tee.x1 - 7, y: tee.y0 + 6, r: 1.8 },
  ],
  // The cup, the flagstick and the pennant.
  finishMarks: [
    {
      d: `M${cup.x - 3} ${cup.y}A3 3 0 1 1 ${cup.x + 3} ${cup.y}A3 3 0 1 1 ${cup.x - 3} ${cup.y}Z`,
      ghost: false,
      amp: 0,
      width: 1.8,
    },
    { d: `M${cup.x} ${cup.y}V${cup.y - 44}`, ghost: false, over: 0, amp: 0.2, width: 1.8 },
    {
      d: `M${cup.x} ${cup.y - 44}L${cup.x + 22} ${cup.y - 38}L${cup.x} ${cup.y - 32}`,
      ghost: false,
      over: 0,
      amp: 0.2,
      width: 2,
    },
  ],
  // Tee to landing zone, round the dogleg, up onto the green.
  route: {
    legs: [
      `M123 386 C112 340 106 300 118 262`,
      `M118 262 C128 228 158 200 196 184`,
      `M196 184 C212 176 214 150 210 126`,
    ],
    styles: ['cut', 'cut', 'cut'],
    ends: ['split', 'split', 'arrow'],
  },
  runOut: { x: cup.x - 14, y: cup.y + 2 },
  ballRest: { x: cup.x, y: cup.y },
  // Keep the tee, the whole fairway, both bunkers and the flag inside stage and paywall frames.
  frameBounds: { x0: 64, y0: 54, x1: 296, y1: 410 },
  ballProp: { name: 'golf ball', r: 5 },
}
