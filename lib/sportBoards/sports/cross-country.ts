import { SPORT_BOARDS } from '../../drawingSlots'
import type { FieldLine, Pt, SportBoardSpec } from '../types'

// Portrait cross-country course: a taped trail snaking up the board between
// two hills (drawn as topographic contours), with km split flags along the
// way and the finish chute and checkered flag at the top.

type Cubic = readonly [Pt, Pt, Pt, Pt]
const P = (x: number, y: number): Pt => ({ x, y })
const legsC: readonly [Cubic, Cubic, Cubic] = [
  [P(156, 404), P(190, 370), P(92, 352), P(112, 300)],
  [P(112, 300), P(126, 262), P(214, 266), P(212, 214)],
  [P(212, 214), P(210, 168), P(170, 160), P(170, 96)],
]
const cubicD = ([a, b, c, e]: Cubic, move = true) =>
  `${move ? `M${a.x} ${a.y} ` : ''}C${b.x} ${b.y} ${c.x} ${c.y} ${e.x} ${e.y}`

const at = ([a, b, c, e]: Cubic, t: number): Pt => {
  const u = 1 - t
  return {
    x: u * u * u * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t * t * t * e.x,
    y: u * u * u * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t * t * t * e.y,
  }
}
/** One trail edge: the whole course offset sideways by `off` (+ is the runner's left). */
function edge(off: number): string {
  const pts: Pt[] = []
  legsC.forEach((c, li) => {
    for (let i = li ? 1 : 0; i <= 16; i++) pts.push(at(c, i / 16))
  })
  const out = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)]
    const b = pts[Math.min(pts.length - 1, i + 1)]
    const m = Math.hypot(b.x - a.x, b.y - a.y) || 1
    return { x: p.x + ((b.y - a.y) / m) * off, y: p.y - ((b.x - a.x) / m) * off }
  })
  return 'M' + out.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')
}

/** A soft, slightly lopsided closed contour, for the hills. */
function contour(cx: number, cy: number, rx: number, ry: number, lean: number): string {
  const k = 0.5523
  const t = { x: cx + lean, y: cy - ry }
  const r = { x: cx + rx, y: cy }
  const b = { x: cx - lean, y: cy + ry }
  const l = { x: cx - rx, y: cy }
  return [
    `M${t.x} ${t.y}`,
    `C${t.x + rx * k} ${t.y} ${r.x} ${r.y - ry * k} ${r.x} ${r.y}`,
    `C${r.x} ${r.y + ry * k} ${b.x + rx * k} ${b.y} ${b.x} ${b.y}`,
    `C${b.x - rx * k} ${b.y} ${l.x} ${l.y + ry * k} ${l.x} ${l.y}`,
    `C${l.x} ${l.y - ry * k} ${t.x - rx * k} ${t.y} ${t.x} ${t.y}Z`,
  ].join('')
}

const hillA = { x: 262, y: 344 }
const hillB = { x: 80, y: 196 }
const hillC = { x: 286, y: 150 }

const lines: FieldLine[] = [
  // Trail tape on both sides.
  { d: edge(12), tone: 'dim', ghost: false, amp: 0.5, over: 0 },
  { d: edge(-12), tone: 'dim', ghost: false, amp: 0.5, over: 0 },
  // Hill A, bottom right.
  { d: contour(hillA.x, hillA.y, 58, 40, 6), tone: 'dim', ghost: false, amp: 0.6 },
  { d: contour(hillA.x + 3, hillA.y - 2, 38, 26, 5), tone: 'dim', ghost: false, amp: 0.5 },
  { d: contour(hillA.x + 6, hillA.y - 4, 18, 12, 3), tone: 'dim', ghost: false, amp: 0.4 },
  // Hill B, middle left.
  { d: contour(hillB.x, hillB.y, 54, 44, -6), tone: 'dim', ghost: false, amp: 0.6 },
  { d: contour(hillB.x - 3, hillB.y - 3, 34, 28, -4), tone: 'dim', ghost: false, amp: 0.5 },
  { d: contour(hillB.x - 6, hillB.y - 6, 15, 12, -2), tone: 'dim', ghost: false, amp: 0.4 },
  // A ridge running off the top right.
  { d: contour(hillC.x, hillC.y, 36, 52, 4), tone: 'dim', ghost: false, amp: 0.5 },
  { d: contour(hillC.x + 4, hillC.y - 4, 18, 30, 2), tone: 'dim', ghost: false, amp: 0.4 },
  // Finish chute: funnel in, then the straight run-out lane.
  { d: `M140 140L158 ${96}V64`, ghost: false, over: 0, amp: 0.4 },
  { d: `M200 140L182 ${96}V64`, ghost: false, over: 0, amp: 0.4 },
  // Km split flags where the legs meet.
  { d: `M90 300V282L78 286L90 290`, ghost: false, over: 0, amp: 0.2 },
  { d: `M234 214V196L246 200L234 204`, ghost: false, over: 0, amp: 0.2 },
  // Start line across the trail.
  { d: `M140 410L172 398`, ghost: false, over: 0, amp: 0.2, width: 2.4 },
]

export const crossCountryBoard: SportBoardSpec = {
  sport: 'cross-country',
  name: 'Cross Country',
  ...SPORT_BOARDS['cross-country'],
  firstEvent: 'First meet',
  seed: 41,
  tints: [
    { d: contour(hillA.x, hillA.y, 58, 40, 6), opacity: 0.05 },
    { d: contour(hillA.x + 3, hillA.y - 2, 38, 26, 5), opacity: 0.05 },
    { d: contour(hillB.x, hillB.y, 54, 44, -6), opacity: 0.05 },
    { d: contour(hillB.x - 3, hillB.y - 3, 34, 28, -4), opacity: 0.05 },
    { d: contour(hillC.x, hillC.y, 36, 52, 4), opacity: 0.05 },
    // Checkered flag: two of its four squares filled.
    { d: 'M124 52H134V58H124Z', opacity: 0.85 },
    { d: 'M134 58H144V64H134Z', opacity: 0.85 },
  ],
  lines,
  labels: [
    { text: '1K', x: 68, y: 278, anchor: 'end' },
    { text: '2K', x: 250, y: 192, anchor: 'start' },
  ],
  // The finish line across the chute, the flag pole and the checkered flag.
  finishMarks: [
    { d: 'M158 96H182', ghost: false, over: 0, amp: 0.2, width: 3.2 },
    { d: 'M144 104V50', ghost: false, over: 0, amp: 0.2 },
    { d: 'M144 52H124V64H144', ghost: false, over: 0, amp: 0.2 },
  ],
  route: {
    legs: [cubicD(legsC[0]), cubicD(legsC[1]), cubicD(legsC[2])],
    styles: ['cut', 'cut', 'cut'],
    ends: ['split', 'split', 'arrow'],
  },
  runOut: { x: 170, y: 74 },
  // Keep both hills, the ridge, the start line and the flag inside stage and paywall frames.
  frameBounds: { x0: 20, y0: 44, x1: 326, y1: 416 },
}
