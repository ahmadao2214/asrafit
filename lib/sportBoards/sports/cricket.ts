import { SPORT_BOARDS } from '../../drawingSlots'
import type { FieldLine, SportBoardSpec, TintZone } from '../types'

// Portrait cricket ground: an oval boundary, the dashed 30-yard fielding
// circle, and the 22-yard pitch down the middle, its striker's stumps at the
// top (the finish sits at the top on every board). The athlete is the bowler,
// curving in on the run-up and delivering at the far stumps.
const cx = 170
const cy = 240
const bx = 150
const by = 166
// Pitch strip and creases (stylised, about 3 board units a yard along the pitch).
const pT = 196
const pB = 284
const pW = 11
const bowlT = pT + 8
const bowlB = pB - 8
const popT = bowlT + 12
const popB = bowlB - 12
// The 30-yard circle: a semicircle about each set of stumps, joined by straights.
const r30 = 66

const ellipse = (rx: number, ry: number) =>
  `M${cx - rx} ${cy}A${rx} ${ry} 0 1 1 ${cx + rx} ${cy}A${rx} ${ry} 0 1 1 ${cx - rx} ${cy}Z`
const ring30 = `M${cx - r30} ${bowlB}V${bowlT}A${r30} ${r30} 0 0 1 ${cx + r30} ${bowlT}V${bowlB}A${r30} ${r30} 0 0 1 ${cx - r30} ${bowlB}Z`
const strip = `M${cx - pW} ${pT}H${cx + pW}V${pB}H${cx - pW}Z`

const tints: TintZone[] = [
  { d: ellipse(bx, by), opacity: 0.06 },
  { d: ring30, opacity: 0.05 },
  { d: strip, opacity: 0.16 },
]

const lines: FieldLine[] = [
  // Boundary rope.
  { d: ellipse(bx, by), amp: 0.6 },
  // Sight-screen at the far boundary, behind the bowler's arm.
  {
    d: `M${cx - 22} ${cy + by + 3.5}Q${cx} ${cy + by + 5} ${cx + 22} ${cy + by + 3.5}`,
    tone: 'dim',
    ghost: false,
    over: 0,
    amp: 0.2,
    width: 3,
  },
  // The 30-yard fielding circle.
  { d: ring30, tone: 'dim', ghost: false, dash: [5, 5], amp: 0.3 },
  // The pitch.
  { d: strip, tone: 'dim', ghost: false, over: 0, amp: 0.3 },
  // Bowling creases through the stumps.
  { d: `M${cx - pW + 2} ${bowlT}H${cx + pW - 2}`, ghost: false, over: 0, amp: 0.2 },
  { d: `M${cx - pW + 2} ${bowlB}H${cx + pW - 2}`, ghost: false, over: 0, amp: 0.2 },
  // Popping creases, running wide of the strip.
  { d: `M${cx - pW - 6} ${popT}H${cx + pW + 6}`, ghost: false, over: 0, amp: 0.2 },
  { d: `M${cx - pW - 6} ${popB}H${cx + pW + 6}`, ghost: false, over: 0, amp: 0.2 },
  // Return creases at each end.
  { d: `M${cx - pW + 2} ${popT}V${pT + 1}`, tone: 'dim', ghost: false, over: 0, amp: 0 },
  { d: `M${cx + pW - 2} ${popT}V${pT + 1}`, tone: 'dim', ghost: false, over: 0, amp: 0 },
  { d: `M${cx - pW + 2} ${popB}V${pB - 1}`, tone: 'dim', ghost: false, over: 0, amp: 0 },
  { d: `M${cx + pW - 2} ${popB}V${pB - 1}`, tone: 'dim', ghost: false, over: 0, amp: 0 },
  // The bowler's stumps, in chalk.
  { d: `M${cx - 4} ${bowlB}H${cx + 4}`, ghost: false, over: 0, amp: 0, width: 2.6 },
]

export const cricketBoard: SportBoardSpec = {
  sport: 'cricket',
  name: 'Cricket',
  ...SPORT_BOARDS.cricket,
  firstEvent: 'First game',
  seed: 29,
  tints,
  lines,
  dots: [
    { x: cx - 3, y: bowlB, r: 1.3 },
    { x: cx, y: bowlB, r: 1.3 },
    { x: cx + 3, y: bowlB, r: 1.3 },
  ],
  // The striker's wicket at the top: three stumps and the bails.
  finishMarks: [
    { d: `M${cx - 4.5} ${bowlT}H${cx + 4.5}`, ghost: false, over: 0, amp: 0, width: 3.2 },
  ],
  // A sweeping three-leg run-up from the boundary past the 30-yard ring into the popping crease.
  route: {
    legs: [
      `M132 386 Q80 362 86 304`,
      `M86 304 Q166 348 246 314`,
      `M246 314 Q212 294 ${cx + pW - 1} ${popB - 6}`,
    ],
    styles: ['cut', 'cut', 'cut'],
    ends: ['arrow', 'arrow', 'arrow'],
  },
  target: { x: cx, y: bowlT },
  shotStop: 3,
  ballRest: { x: cx + 9, y: bowlT - 6 },
  // Keep the whole boundary oval inside stage and paywall frames.
  frameBounds: { x0: cx - bx - 6, y0: cy - by - 6, x1: cx + bx + 6, y1: cy + by + 8 },
  ballProp: { name: 'cricket ball', r: 6 },
}
