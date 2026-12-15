import { SPORT_BOARDS } from '../../drawingSlots'
import type { FieldLine, SportBoardSpec } from '../types'

// Side-view orthographic elevation of an Olympic lifting platform and the
// barbell's S-curve bar path: floor start, inward sweep past the knees,
// explosive hip drive, and overhead lockout against the vertical plumb line.
const cx = 170
const pL = 34
const pR = 306
const floorY = 364
const slabB = 378

// Side-profile rack upright on the left of the platform.
const postL = 68
const postR = 74
const postT = 148

// Bumper plate resting on the platform deck at floor start, and key pull heights.
const plateR = 16
const startX = 182
const startY = floorY - plateR
const kneeY = 274
const hipY = 188
const lockX = 168
const lockY = 108
const lockR = 17

const rect = (x0: number, y0: number, x1: number, y1: number) => `M${x0} ${y0}H${x1}V${y1}H${x0}Z`
const circle = (x: number, y: number, r: number) =>
  `M${x - r} ${y}A${r} ${r} 0 1 1 ${x + r} ${y}A${r} ${r} 0 1 1 ${x - r} ${y}Z`

const lines: FieldLine[] = [
  // Platform floor slab: bold top deck, outer steel frame, inner wood/rubber seam.
  { d: `M${pL} ${floorY}H${pR}`, amp: 0.35, width: 2.4 },
  { d: `M${pL} ${floorY}V${slabB}H${pR}V${floorY}`, amp: 0.3, over: 0 },
  {
    d: `M${pL + 4} ${floorY + 7}H${pR - 4}`,
    tone: 'dim',
    ghost: false,
    amp: 0.2,
    over: 0,
    width: 1.1,
  },
  { d: `M110 ${floorY}V${slabB}`, tone: 'dim', ghost: false, amp: 0.1, over: 0 },
  { d: `M230 ${floorY}V${slabB}`, tone: 'dim', ghost: false, amp: 0.1, over: 0 },
  // Floor horizon extensions past the platform ends.
  { d: `M${pL - 12} ${slabB}H${pL}`, tone: 'ghost', ghost: false, amp: 0.15, over: 0 },
  { d: `M${pR} ${slabB}H${pR + 12}`, tone: 'ghost', ghost: false, amp: 0.15, over: 0 },

  // Minimal side-profile squat/lifting rack upright with base ski, gusset, J-cup, and storage plate.
  { d: rect(postL, postT, postR, floorY), ghost: false, amp: 0.3 },
  { d: `M56 ${floorY - 4}H96V${floorY}`, ghost: false, amp: 0.2, over: 0 },
  { d: `M${postR} ${floorY - 18}L88 ${floorY - 4}`, tone: 'dim', ghost: false, amp: 0.15, over: 0 },
  { d: `M${postR} 214H86V224H${postR}`, ghost: false, amp: 0.15, over: 0 },
  { d: `M${postL - 3} ${postT}H${postR + 3}`, ghost: false, amp: 0.15, over: 0 },
  { d: `M56 292H${postL}`, tone: 'dim', ghost: false, amp: 0.1, over: 0 },
  { d: rect(58, 274, 64, 310), tone: 'dim', ghost: false, amp: 0.2 },

  // Vertical plumb-line guide up the center of the lift.
  { d: `M${cx} 82V${floorY}`, tone: 'dim', ghost: false, amp: 0.2, over: 0, dash: [4, 5] },

  // Left height-zone scale hairline and horizontal zone guides (Floor / Knee / Hip / Lockout).
  { d: `M42 ${lockY}V${startY}`, tone: 'ghost', ghost: false, amp: 0.15, over: 0, dash: [2, 6] },
  { d: `M122 ${kneeY}H218`, tone: 'ghost', ghost: false, amp: 0.15, over: 0, dash: [3, 6] },
  { d: `M122 ${hipY}H218`, tone: 'ghost', ghost: false, amp: 0.15, over: 0, dash: [3, 6] },

  // Side-profile 450 mm Olympic bumper plate resting at floor start: tire, recessed dish, sleeve hub.
  { d: circle(startX, startY, plateR), amp: 0.3, width: 2 },
  { d: circle(startX, startY, 10), tone: 'dim', ghost: false, amp: 0.2 },
  { d: circle(startX, startY, 4.5), ghost: false, amp: 0.15 },
]

// Height-zone ticks along the left elevation scale (Lockout, Hip, Knee, Floor).
for (const y of [lockY, hipY, kneeY, startY]) {
  lines.push({ d: `M38 ${y}H50`, tone: 'dim', ghost: false, amp: 0.1, over: 0 })
}

export const weightliftingBoard: SportBoardSpec = {
  sport: 'weightlifting',
  name: 'Weightlifting',
  ...SPORT_BOARDS.weightlifting,
  firstEvent: 'First meet',
  seed: 61,
  tints: [
    { d: rect(pL, floorY, pR, slabB), opacity: 0.14 },
    { d: rect(110, floorY, 230, slabB), opacity: 0.08 },
    { d: rect(postL, postT, postR, floorY), opacity: 0.1 },
    { d: circle(startX, startY, plateR), opacity: 0.1 },
    { d: circle(lockX, lockY, lockR), opacity: 0.08 },
  ],
  lines,
  dots: [
    { x: startX, y: startY, r: 2.2 },
    { x: 71, y: 164, r: 1.2, tone: 'dim' },
    { x: 71, y: 182, r: 1.2, tone: 'dim' },
    { x: 71, y: 200, r: 1.2, tone: 'dim' },
    { x: 71, y: 240, r: 1.2, tone: 'dim' },
    { x: 71, y: 258, r: 1.2, tone: 'dim' },
  ],
  // Horizontal overhead lockout line and target barbell plate silhouette.
  finishMarks: [
    { d: `M82 ${lockY}H${lockX - lockR - 3}`, ghost: false, over: 0, amp: 0.2, width: 2.4 },
    { d: `M82 ${lockY - 6}V${lockY + 6}`, ghost: false, over: 0, amp: 0.1, width: 2 },
    { d: `M${lockX + lockR + 3} ${lockY}H256`, ghost: false, over: 0, amp: 0.2, width: 2.4 },
    { d: `M256 ${lockY - 6}V${lockY + 6}`, ghost: false, over: 0, amp: 0.1, width: 2 },
    { d: circle(lockX, lockY, lockR), ghost: false, amp: 0.25, width: 2.6 },
    { d: circle(lockX, lockY, 11), ghost: false, amp: 0.2, width: 1.2, dash: [4, 4] },
  ],
  route: {
    // Olympic S-curve bar path: floor to knee, knee to hip power position, turnover to overhead lockout.
    legs: [
      `M${startX} ${startY} Q166 312 156 ${kneeY}`,
      `M156 ${kneeY} C148 242 186 218 186 ${hipY}`,
      `M186 ${hipY} C186 158 ${lockX} 148 ${lockX} ${lockY + lockR + 4}`,
    ],
    styles: ['cut', 'cut', 'cut'],
    ends: ['split', 'split', 'arrow'],
  },
  // Settle cleanly inside the overhead lockout barbell plate hub.
  runOut: { x: lockX, y: lockY },
  // Keep the full elevation from platform slab to overhead lockout inside stage and paywall frames.
  frameBounds: { x0: 24, y0: 78, x1: 318, y1: 388 },
}
