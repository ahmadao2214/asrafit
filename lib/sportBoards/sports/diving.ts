import { SPORT_BOARDS } from '../../drawingSlots'
import type { FieldLine, SportBoardSpec } from '../types'

// Side-view orthographic elevation of a diving tower, 10 m platform and 3 m
// springboard cantilevered over a deep diving well, with a parabolic flight
// arc plunging cleanly into the water surface.
const tL = 38
const tR = 62
const deckY = 316

// 10 m top platform and 3 m springboard below it.
const p10Y = 154
const p10Tip = 130
const p3Y = 250
const p3Tip = 122
const fulcrumX = 94

// Sunken diving well basin and water surface.
const poolL = 76
const poolR = 308
const waterY = 336
const basinB = 396
const entryX = 240

const rect = (x0: number, y0: number, x1: number, y1: number) => `M${x0} ${y0}H${x1}V${y1}H${x0}Z`
const circle = (x: number, y: number, r: number) =>
  `M${x - r} ${y}A${r} ${r} 0 1 1 ${x + r} ${y}A${r} ${r} 0 1 1 ${x - r} ${y}Z`

const lines: FieldLine[] = [
  // Pool deck edges and sunken concrete diving well walls.
  { d: `M26 ${deckY}H${poolL}`, amp: 0.3, over: 0 },
  { d: `M${poolL} ${deckY}V${basinB}H${poolR}V${deckY}`, amp: 0.35, width: 2, over: 0 },
  { d: `M${poolR} ${deckY}H318`, amp: 0.3, over: 0 },

  // Horizontal water surface line and subtle deep-well strata.
  { d: `M${poolL} ${waterY}H${poolR}`, amp: 0.45, width: 1.8, over: 0 },
  {
    d: `M${poolL + 12} ${waterY + 20}H${poolR - 12}`,
    tone: 'ghost',
    ghost: false,
    amp: 0.35,
    over: 0,
    dash: [8, 8],
  },
  {
    d: `M${poolL + 18} ${waterY + 42}H${poolR - 18}`,
    tone: 'ghost',
    ghost: false,
    amp: 0.3,
    over: 0,
    dash: [6, 10],
  },

  // Pool exit ladder on the far-right wall.
  {
    d: `M298 ${deckY - 12}Q298 ${deckY - 18} 304 ${deckY - 18}H310V${deckY}`,
    tone: 'dim',
    ghost: false,
    amp: 0.15,
    over: 0,
  },
  { d: `M298 ${deckY - 12}V374`, tone: 'dim', ghost: false, amp: 0.15, over: 0 },

  // Vertical concrete diving tower column and rear access ladder rail.
  { d: `M${tL} ${deckY}V${p10Y}`, amp: 0.35, width: 2, over: 0 },
  { d: `M${tR} ${deckY}V${p10Y + 12}`, amp: 0.35, width: 2, over: 0 },
  { d: `M30 ${p10Y - 12}V${deckY}`, tone: 'dim', ghost: false, amp: 0.2, over: 0 },

  // 10 m platform cantilevered slab with tapered haunch and rear guardrail.
  { d: `M${tL} ${p10Y}H${p10Tip}V${p10Y + 4}H88L${tR} ${p10Y + 12}`, amp: 0.3, width: 2, over: 0 },
  { d: `M${tL} ${p10Y - 14}H84V${p10Y}`, tone: 'dim', ghost: false, amp: 0.2, over: 0 },
  { d: `M${tL} ${p10Y - 14}V${p10Y}`, tone: 'dim', ghost: false, amp: 0.15, over: 0 },
  { d: `M${tL} ${p10Y - 7}H84`, tone: 'ghost', ghost: false, amp: 0.15, over: 0 },

  // 3 m springboard cantilevered below, with its fulcrum roller and support bracket.
  { d: `M${tR} ${p3Y}H${p3Tip}`, amp: 0.25, width: 2, over: 0 },
  {
    d: `M${tR} ${p3Y + 10}H${fulcrumX + 8}L${tR} ${p3Y + 24}`,
    tone: 'dim',
    ghost: false,
    amp: 0.2,
    over: 0,
  },
  { d: circle(fulcrumX, p3Y + 5, 4.5), tone: 'dim', ghost: false, amp: 0.15 },

  // Subtle vertical plunge reference beneath the entry target.
  {
    d: `M${entryX} ${waterY + 12}V${basinB - 6}`,
    tone: 'ghost',
    ghost: false,
    amp: 0.15,
    over: 0,
    dash: [3, 5],
  },
]

// Access ladder rungs up the back of the tower.
for (let y = 170; y <= 304; y += 18) {
  lines.push({ d: `M30 ${y}H${tL}`, tone: 'dim', ghost: false, amp: 0.1, over: 0 })
}
// Submerged pool ladder rungs on the right wall.
for (const ry of [334, 350, 366]) {
  lines.push({ d: `M298 ${ry}H${poolR}`, tone: 'dim', ghost: false, amp: 0.1, over: 0 })
}

export const divingBoard: SportBoardSpec = {
  sport: 'diving',
  name: 'Diving',
  ...SPORT_BOARDS.diving,
  firstEvent: 'First meet',
  seed: 31,
  tints: [
    { d: rect(poolL, waterY, poolR, basinB), opacity: 0.14 },
    { d: rect(poolL, waterY + 28, poolR, basinB), opacity: 0.08 },
    { d: rect(tL, p10Y, tR, deckY), opacity: 0.09 },
    { d: `M${tL} ${p10Y}H${p10Tip}V${p10Y + 4}H88L${tR} ${p10Y + 12}H${tL}Z`, opacity: 0.11 },
  ],
  lines,
  dots: [{ x: fulcrumX, y: p3Y + 5, r: 1.5, tone: 'dim' }],
  // Crisp water-entry surface target and foreshortened ripple arcs.
  finishMarks: [
    { d: `M${entryX - 18} ${waterY}H${entryX + 18}`, ghost: false, over: 0, amp: 0.2, width: 3 },
    {
      d: `M${entryX - 14} ${waterY + 5}Q${entryX} ${waterY + 10} ${entryX + 14} ${waterY + 5}`,
      ghost: false,
      over: 0,
      amp: 0.2,
      width: 1.8,
    },
    {
      d: `M${entryX - 21} ${waterY + 10}Q${entryX} ${waterY + 16} ${entryX + 21} ${waterY + 10}`,
      ghost: false,
      over: 0,
      amp: 0.2,
      width: 1.3,
      dash: [4, 4],
    },
  ],
  route: {
    // Approach & takeoff spring off the platform tip, soaring parabolic apex, crisp vertical plunge into water.
    legs: [
      `M46 ${p10Y - 4} L110 ${p10Y - 4} Q${p10Tip} ${p10Y - 4} 150 112`,
      `M150 112 C164 85 214 86 232 184`,
      `M232 184 C239 220 ${entryX} 274 ${entryX} ${waterY - 4}`,
    ],
    styles: ['cut', 'cut', 'cut'],
    ends: ['split', 'split', 'arrow'],
  },
  // Vertical splash-free entry settling cleanly beneath the water surface.
  runOut: { x: entryX, y: waterY + 30 },
  // Keep tower, platforms, full flight apex, water surface and deep well inside stage and paywall frames.
  frameBounds: { x0: 22, y0: 84, x1: 322, y1: 402 },
}
