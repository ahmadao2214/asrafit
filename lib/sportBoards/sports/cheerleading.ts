import { SPORT_BOARDS } from '../../drawingSlots'
import type { ChalkDot, FieldLine, SportBoardSpec, TintZone } from '../types'

// A 54 × 42 ft competition cheer floor: nine 6 ft bonded foam panels with crisp
// dashed velcro seams, a bold center X, symmetrical 8-count V/pyramid stunt
// formation dots, and an in-bounds center-front showpiece hit mark.
// All 3 choreographic blocking legs and the final showpiece hit stay 100% inside
// the 9-strip mat. 1 ft = f board units.
const L = 17
const R = 323
const f = (R - L) / 54
const T = 94
const B = T + 42 * f
const strip = 6 * f
const cx = (L + R) / 2
const cy = (T + B) / 2
const rect = (x0: number, y0: number, x1: number, y1: number) => `M${x0} ${y0}H${x1}V${y1}H${x0}Z`

// Center-front stage accent and showpiece hit spot, cleanly inside the top edge.
const stageY = T + 10
const hitY = T + 32

const tints: TintZone[] = [
  { d: rect(L, T, R, B), opacity: 0.06 },
  // Subtle alternating panel tone so the 9 vertical strips read at a glance.
  { d: rect(L, T, L + strip, B), opacity: 0.04 },
  { d: rect(L + 2 * strip, T, L + 3 * strip, B), opacity: 0.04 },
  { d: rect(L + 6 * strip, T, L + 7 * strip, B), opacity: 0.04 },
  { d: rect(L + 8 * strip, T, R, B), opacity: 0.04 },
  // Center strip (strip 5 of 9), anchoring the pyramid and showpiece hit.
  { d: rect(L + 4 * strip, T, L + 5 * strip, B), opacity: 0.09 },
  // Center-front showpiece stage pad inside the front edge.
  { d: rect(L + 3.5 * strip, stageY, L + 5.5 * strip, T + 52), opacity: 0.11 },
]

const lines: FieldLine[] = [{ d: rect(L, T, R, B), amp: 0.5, width: 2.0 }]

// Velcro seams between the nine vertical strips, plus front/back strip ticks.
for (let i = 1; i < 9; i++) {
  const x = L + i * strip
  lines.push({ d: `M${x} ${T}V${B}`, tone: 'dim', ghost: false, over: 0, amp: 0.2, dash: [7, 4] })
  lines.push({ d: `M${x} ${T - 6}V${T}`, tone: 'dim', ghost: false, over: 0, amp: 0.1 })
  lines.push({ d: `M${x} ${B}V${B + 6}`, tone: 'dim', ghost: false, over: 0, amp: 0.1 })
}

// The iconic center X.
const xr = 8
lines.push({
  d: `M${cx - xr} ${cy - xr}L${cx + xr} ${cy + xr}`,
  ghost: false,
  over: 0.5,
  amp: 0.2,
  width: 2.2,
})
lines.push({
  d: `M${cx + xr} ${cy - xr}L${cx - xr} ${cy + xr}`,
  ghost: false,
  over: 0.5,
  amp: 0.2,
  width: 2.2,
})

// Symmetrical 8-count V / pyramid stunt formation dots, mirrored across center strip.
const formationRows = [
  [1.7 * strip, T + 38],
  [2.5 * strip, T + 90],
  [3.3 * strip, T + 144],
  [3.9 * strip, T + 198],
] as const

const dots: ChalkDot[] = []
for (const [dx, y] of formationRows) {
  dots.push({ x: cx - dx, y, r: 4.6 }, { x: cx + dx, y, r: 4.6 })
}

// Subtle dim V-pyramid alignment guides connecting each wing of the formation.
const [frontDx, frontY] = formationRows[0]
const [backDx, backY] = formationRows[formationRows.length - 1]
lines.push(
  {
    d: `M${cx - backDx} ${backY}L${cx - frontDx} ${frontY}`,
    tone: 'dim',
    ghost: false,
    over: 0,
    amp: 0,
    dash: [4, 4],
    width: 1.5,
  },
  {
    d: `M${cx + backDx} ${backY}L${cx + frontDx} ${frontY}`,
    tone: 'dim',
    ghost: false,
    over: 0,
    amp: 0,
    dash: [4, 4],
    width: 1.5,
  }
)

// 3-leg choreographic blocking coordinates (100% inside the 9-strip mat).
const p0 = { x: cx - 3.35 * strip, y: B - 18 }
const p1 = { x: cx - 1.35 * strip, y: cy + 56 }
const p2 = { x: cx + 0.48 * strip, y: cy - 22 }
const p3 = { x: cx, y: T + 54 }
// Control point chosen so Leg 2 passes directly through the center X (cx, cy) at t = 0.5.
const c2x = 2 * cx - 0.5 * (p1.x + p2.x)
const c2y = 2 * cy - 0.5 * (p1.y + p2.y)
// Tangent-matched first control point for Leg 3 so the transition at p2 is C1-smooth.
const c3ax = p2.x + (p2.x - c2x) * 1.35
const c3ay = p2.y + (p2.y - c2y) * 1.35

export const cheerleadingBoard: SportBoardSpec = {
  sport: 'cheerleading',
  name: 'Cheerleading',
  ...SPORT_BOARDS.cheerleading,
  firstEvent: 'First meet',
  seed: 53,
  tints,
  lines,
  dots,
  finishMarks: [
    // Stage-front accent line inside the front boundary across the center 3 strips.
    {
      d: `M${L + 3 * strip} ${stageY}H${L + 6 * strip}`,
      ghost: false,
      over: 0,
      amp: 0.2,
      width: 3.4,
    },
    // Center-front showpiece hit brackets framing the final hit spot inside the floor.
    {
      d: `M${cx - 16} ${hitY - 10}L${cx - 21} ${hitY}L${cx - 16} ${hitY + 10}`,
      ghost: false,
      over: 0,
      amp: 0.15,
      width: 2.2,
    },
    {
      d: `M${cx + 16} ${hitY - 10}L${cx + 21} ${hitY}L${cx + 16} ${hitY + 10}`,
      ghost: false,
      over: 0,
      amp: 0.15,
      width: 2.2,
    },
  ],
  route: {
    // Leg 1: back-left formation entry curving toward center.
    // Leg 2: pyramid/stunt transition sweeping directly through the center X.
    // Leg 3: center-front showpiece hit snapping into the front-center stage mark.
    legs: [
      `M${p0.x} ${p0.y} Q${cx - 2.2 * strip} ${cy + 58} ${p1.x} ${p1.y}`,
      `M${p1.x} ${p1.y} Q${c2x} ${c2y} ${p2.x} ${p2.y}`,
      `M${p2.x} ${p2.y} C${c3ax} ${c3ay} ${cx} ${T + 72} ${p3.x} ${p3.y}`,
    ],
    styles: ['cut', 'cut', 'cut'],
    ends: ['split', 'split', 'arrow'],
  },
  // Final showpiece hit lands cleanly inside the center-front stage mark, never past the mat edge.
  runOut: { x: cx, y: hitY },
  // Keep the whole 9-strip floor and its seam ticks inside stage and paywall frames.
  frameBounds: { x0: L - 6, y0: T - 10, x1: R + 6, y1: B + 10 },
}
